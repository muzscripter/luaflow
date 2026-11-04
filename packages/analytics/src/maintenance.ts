import type { AuditLogService } from '@luaflow/audit-log';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { checkVariantValues } from './experimentation/experiments.service.js';
import { refreshStaleSegmentSizes } from './experimentation/segment-size.js';

const DAY_MS = 86_400_000;
const PURGE_BATCH = 5_000;
/** Per experience per sweep, so one huge backlog cannot hold the worker for long. */
const PURGE_MAX_BATCHES = 20;
/** Segment recounts per studio per sweep, and per sweep overall, so counting stays bounded. */
const SEGMENT_RECOUNTS_PER_ORG = 10;
const SEGMENT_RECOUNTS_PER_SWEEP = 200;

export interface MaintenanceResult {
  experimentsStarted: number;
  experimentsSkipped: number;
  experimentsCompleted: number;
  eventsPurged: number;
  feedbackPurged: number;
  segmentsRecounted: number;
}

/**
 * Background upkeep for analytics, run by the worker sweep as the system:
 * - starts SCHEDULED experiments at their planned start. A person approved the schedule (the
 *   approver is kept); the start is audited with that approver in the metadata.
 * - completes RUNNING experiments whose planned end has passed (the resolver already stopped
 *   serving them), so results freeze at the planned end.
 * - deletes raw SDK events older than the experience's raw retention, in bounded batches.
 *   Rollups (players, player days) are kept.
 * - deletes in-game player feedback older than the experience's feedback retention (30 days
 *   unless a member changed it), whatever its status.
 * - recounts the cached member counts of active segments that went stale, stalest first.
 */
export class AnalyticsMaintenance {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  /** `orgIds` limits the run (tests); the worker sweeps every org. */
  async run(options: { orgIds?: readonly string[] } = {}): Promise<MaintenanceResult> {
    const result: MaintenanceResult = {
      experimentsStarted: 0,
      experimentsSkipped: 0,
      experimentsCompleted: 0,
      eventsPurged: 0,
      feedbackPurged: 0,
      segmentsRecounted: 0,
    };
    const orgIds = options.orgIds ?? this.orgIds();
    for await (const orgId of orgIds) {
      const now = this.clock();
      await withTenant(this.db, orgId, async (tx) => {
        await this.startScheduled(tx, orgId, now, result);
        await this.completeEnded(tx, orgId, now, result);
      });
      result.eventsPurged += await this.purge(orgId, now);
      result.feedbackPurged += await this.purgeFeedback(orgId, now);
      const room = SEGMENT_RECOUNTS_PER_SWEEP - result.segmentsRecounted;
      if (room > 0) {
        result.segmentsRecounted += await refreshStaleSegmentSizes(
          this.db,
          orgId,
          now,
          Math.min(SEGMENT_RECOUNTS_PER_ORG, room),
        );
      }
    }
    return result;
  }

  private async *orgIds(): AsyncGenerator<string> {
    let cursor: string | undefined;
    for (;;) {
      const orgs = await this.db.organization.findMany({
        where: { deletedAt: null },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 500,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      for (const org of orgs) yield org.id;
      if (orgs.length < 500) return;
      cursor = orgs[orgs.length - 1]?.id;
    }
  }

  private async startScheduled(
    tx: TransactionClient,
    orgId: string,
    now: Date,
    result: MaintenanceResult,
  ) {
    const due = await tx.experiment.findMany({
      where: {
        orgId,
        status: 'SCHEDULED',
        plannedStartAt: { lte: now },
        approvedById: { not: null },
      },
      include: { variants: true },
      take: 100,
    });
    for (const experiment of due) {
      const expired = experiment.plannedEndAt !== null && experiment.plannedEndAt <= now;
      const clash = await tx.experiment.findFirst({
        where: {
          orgId,
          projectId: experiment.projectId,
          key: experiment.key,
          status: 'RUNNING',
          id: { not: experiment.id },
        },
        select: { id: true },
      });
      const valuesFit = await checkVariantValues(
        tx,
        orgId,
        experiment.projectId,
        experiment.key,
        experiment.variants.map((v) => ({ key: v.key, value: v.value })),
      ).then(
        () => true,
        () => false,
      );
      // Anything that would make a person's start fail leaves it SCHEDULED for them to fix.
      if (expired || clash || !valuesFit) {
        result.experimentsSkipped += 1;
        continue;
      }
      const updated = await tx.experiment.updateMany({
        where: { orgId, id: experiment.id, status: 'SCHEDULED' },
        data: { status: 'RUNNING', startedAt: now },
      });
      if (updated.count !== 1) continue;
      await this.audit.record(
        {
          orgId,
          actor: { type: 'SYSTEM' },
          action: 'experiment.started',
          targetType: 'experiment',
          targetId: experiment.id,
          metadata: {
            projectId: experiment.projectId,
            key: experiment.key,
            from: 'SCHEDULED',
            to: 'RUNNING',
            scheduledBy: experiment.approvedById,
          },
        },
        tx,
      );
      result.experimentsStarted += 1;
    }
  }

  private async completeEnded(
    tx: TransactionClient,
    orgId: string,
    now: Date,
    result: MaintenanceResult,
  ) {
    const ended = await tx.experiment.findMany({
      where: { orgId, status: 'RUNNING', plannedEndAt: { lte: now } },
      select: { id: true, projectId: true, key: true, plannedEndAt: true },
      take: 100,
    });
    for (const experiment of ended) {
      const updated = await tx.experiment.updateMany({
        where: { orgId, id: experiment.id, status: 'RUNNING' },
        data: { status: 'COMPLETED', endedAt: experiment.plannedEndAt },
      });
      if (updated.count !== 1) continue;
      await this.audit.record(
        {
          orgId,
          actor: { type: 'SYSTEM' },
          action: 'experiment.stopped',
          targetType: 'experiment',
          targetId: experiment.id,
          metadata: {
            projectId: experiment.projectId,
            key: experiment.key,
            from: 'RUNNING',
            to: 'COMPLETED',
            reason: 'planned_end',
          },
        },
        tx,
      );
      result.experimentsCompleted += 1;
    }
  }

  private async purge(orgId: string, now: Date): Promise<number> {
    const settings = await withTenant(this.db, orgId, (tx) =>
      tx.analyticsSettings.findMany({
        where: { orgId, firstEventAt: { not: null } },
        select: { projectId: true, rawRetentionDays: true },
      }),
    );
    let purged = 0;
    for (const s of settings) {
      const before = new Date(now.getTime() - s.rawRetentionDays * DAY_MS);
      for (let i = 0; i < PURGE_MAX_BATCHES; i += 1) {
        // One short transaction per batch keeps locks small.
        const deleted = await withTenant(
          this.db,
          orgId,
          (tx) => tx.$executeRaw`
            DELETE FROM analytics_events WHERE id IN (
              SELECT id FROM analytics_events
              WHERE org_id = ${orgId}::uuid AND project_id = ${s.projectId}::uuid
                AND occurred_at < ${before}
              LIMIT ${PURGE_BATCH})`,
        );
        purged += deleted;
        if (deleted < PURGE_BATCH) break;
      }
    }
    return purged;
  }

  private async purgeFeedback(orgId: string, now: Date): Promise<number> {
    // Experiences without settings never received feedback, so the join loses nothing.
    return withTenant(
      this.db,
      orgId,
      (tx) => tx.$executeRaw`
        DELETE FROM player_feedback f
        USING analytics_settings s
        WHERE f.org_id = ${orgId}::uuid AND s.org_id = f.org_id AND s.project_id = f.project_id
          AND f.received_at < ${now}::timestamptz - make_interval(days => s.feedback_retention_days)`,
    );
  }
}
