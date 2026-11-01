import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  SegmentDefinitionSchema,
  type SaveSegmentRequest,
  type SegmentDefinition,
  type SegmentDto,
  type SegmentEstimateDto,
  type SegmentSizeDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type Prisma, type TransactionClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import {
  requireProject,
  userActor,
  type ExperimentationAuthorizer,
  type ServiceOptions,
} from './access.js';
import { cachedSize, isFresh, recountSegment } from './segment-size.js';
import { assertSegmentCompiles, countSegment } from './segment-sql.js';

type SegmentRow = Prisma.SegmentGetPayload<object>;

export interface SegmentSnapshotDto {
  id: string;
  definition: SegmentDefinition;
  size: number;
  takenById: string;
  takenAt: string;
}

const NOT_FOUND = 'Segment not found.';

/** Stored definitions were validated on save; parse again so a bad row cannot reach the SQL. */
export function parseDefinition(value: unknown): SegmentDefinition {
  const parsed = SegmentDefinitionSchema.safeParse(value);
  if (!parsed.success) throw new AppError('internal', 'A stored segment could not be read.');
  return parsed.data;
}

/**
 * Reusable audiences over shipLua's per-player totals. Segments are dynamic: membership is
 * evaluated when used (estimate, experiment targeting, config rules). Snapshots freeze the
 * definition and size at one moment for comparison.
 */
export class SegmentsService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: ExperimentationAuthorizer,
    private readonly audit: AuditLogService,
    private readonly options: ServiceOptions = {},
  ) {}

  private now() {
    return this.options.clock?.() ?? new Date();
  }

  async list(
    ctx: MembershipContext,
    projectId: string,
    options: { includeArchived?: boolean } = {},
  ): Promise<SegmentDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await requireProject(tx, orgId, projectId);
      const rows = await tx.segment.findMany({
        where: { orgId, projectId, ...(options.includeArchived ? {} : { status: 'ACTIVE' }) },
        orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
        take: 200,
      });
      const usage = await this.usage(
        tx,
        orgId,
        rows.map((r) => r.id),
      );
      return rows.map((row) => toDto(row, usage.get(row.id)));
    });
  }

  async get(ctx: MembershipContext, projectId: string, segmentId: string): Promise<SegmentDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const row = await this.find(tx, orgId, projectId, segmentId);
      const usage = await this.usage(tx, orgId, [row.id]);
      return toDto(row, usage.get(row.id));
    });
  }

  async create(
    ctx: MembershipContext,
    projectId: string,
    input: SaveSegmentRequest,
    request: RequestMeta,
  ): Promise<SegmentDto> {
    await this.authorizer.assertAllowed(ctx, 'segment.manage', {}, request);
    assertSegmentCompiles(input.definition);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await requireProject(tx, orgId, projectId);
      const row = await tx.segment.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          name: input.name,
          description: input.description,
          definition: input.definition,
          createdById: ctx.membership.userId,
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: userActor(ctx),
          action: 'segment.created',
          targetType: 'segment',
          targetId: row.id,
          metadata: { projectId },
          request,
        },
        tx,
      );
      return toDto(row, undefined);
    });
  }

  async update(
    ctx: MembershipContext,
    projectId: string,
    segmentId: string,
    input: SaveSegmentRequest,
    request: RequestMeta,
  ): Promise<SegmentDto> {
    await this.authorizer.assertAllowed(ctx, 'segment.manage', {}, request);
    assertSegmentCompiles(input.definition);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, orgId, projectId, segmentId);
      if (existing.status === 'ARCHIVED') {
        throw new AppError('conflict', 'Archived segments cannot be edited.');
      }
      // Editing the definition changes who running experiments and config rules target.
      const row = await tx.segment.update({
        where: { id: existing.id },
        data: {
          name: input.name,
          description: input.description,
          definition: input.definition,
          // The cached count belonged to the old definition.
          lastSize: null,
          lastActiveMatching: null,
          lastActivePlayers: null,
          lastEstimatedAt: null,
        },
      });
      const usage = await this.usage(tx, orgId, [row.id]);
      await this.audit.record(
        {
          orgId,
          actor: userActor(ctx),
          action: 'segment.updated',
          targetType: 'segment',
          targetId: row.id,
          metadata: {
            projectId,
            experiments: usage.get(row.id)?.experiments ?? 0,
            configRules: usage.get(row.id)?.configRules ?? 0,
          },
          request,
        },
        tx,
      );
      return toDto(row, usage.get(row.id));
    });
  }

  /**
   * Archived segments drop out of pickers, but experiments and rules that already use one keep
   * targeting it (the reference is kept; segments are never deleted).
   */
  async archive(
    ctx: MembershipContext,
    projectId: string,
    segmentId: string,
    request: RequestMeta,
  ): Promise<SegmentDto> {
    await this.authorizer.assertAllowed(ctx, 'segment.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, orgId, projectId, segmentId);
      const row =
        existing.status === 'ARCHIVED'
          ? existing
          : await tx.segment.update({ where: { id: existing.id }, data: { status: 'ARCHIVED' } });
      if (existing.status !== 'ARCHIVED') {
        await this.audit.record(
          {
            orgId,
            actor: userActor(ctx),
            action: 'segment.archived',
            targetType: 'segment',
            targetId: row.id,
            metadata: { projectId },
            request,
          },
          tx,
        );
      }
      const usage = await this.usage(tx, orgId, [row.id]);
      return toDto(row, usage.get(row.id));
    });
  }

  /** Size of a definition right now (not saved). */
  async estimate(
    ctx: MembershipContext,
    projectId: string,
    definition: SegmentDefinition,
  ): Promise<SegmentEstimateDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    assertSegmentCompiles(definition);
    const orgId = ctx.org.id;
    const now = this.now();
    return withTenant(this.db, orgId, async (tx) => {
      await requireProject(tx, orgId, projectId);
      const counts = await countSegment(tx, definition, { orgId, projectId, now });
      return toEstimate(counts, now);
    });
  }

  /**
   * Member count of a saved segment: the cached count while it is fresh, otherwise counted now
   * and cached (see segment-size.ts). `refresh` counts again regardless.
   */
  async size(
    ctx: MembershipContext,
    projectId: string,
    segmentId: string,
    options: { refresh?: boolean } = {},
  ): Promise<SegmentSizeDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const now = this.now();
    return withTenant(this.db, orgId, async (tx) => {
      const segment = await this.find(tx, orgId, projectId, segmentId);
      const cached = !options.refresh && isFresh(segment, now) ? cachedSize(segment) : null;
      return cached ?? recountSegment(tx, segment, now);
    });
  }

  /** Freezes the definition and current size, and records it as the segment's latest size. */
  async snapshot(
    ctx: MembershipContext,
    projectId: string,
    segmentId: string,
    request: RequestMeta,
  ): Promise<SegmentSnapshotDto> {
    await this.authorizer.assertAllowed(ctx, 'segment.manage', {}, request);
    const orgId = ctx.org.id;
    const now = this.now();
    return withTenant(this.db, orgId, async (tx) => {
      const segment = await this.find(tx, orgId, projectId, segmentId);
      const definition = parseDefinition(segment.definition);
      const counts = await countSegment(tx, definition, { orgId, projectId, now });
      const snapshot = await tx.segmentSnapshot.create({
        data: {
          id: uuidv7(),
          orgId,
          segmentId: segment.id,
          definition: definition,
          size: counts.size,
          takenById: ctx.membership.userId,
          takenAt: now,
        },
      });
      // Also the cached count; a snapshot is not an edit, so updatedAt stays.
      await tx.segment.update({
        where: { id: segment.id },
        data: {
          lastSize: counts.size,
          lastActiveMatching: counts.activeMatching,
          lastActivePlayers: counts.activePlayers,
          lastEstimatedAt: now,
          updatedAt: segment.updatedAt,
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: userActor(ctx),
          action: 'segment.snapshot_taken',
          targetType: 'segment',
          targetId: segment.id,
          metadata: { projectId, size: counts.size },
          request,
        },
        tx,
      );
      return toSnapshotDto(snapshot);
    });
  }

  async listSnapshots(
    ctx: MembershipContext,
    projectId: string,
    segmentId: string,
  ): Promise<SegmentSnapshotDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const segment = await this.find(tx, orgId, projectId, segmentId);
      const rows = await tx.segmentSnapshot.findMany({
        where: { orgId, segmentId: segment.id },
        orderBy: { takenAt: 'desc' },
        take: 100,
      });
      return rows.map(toSnapshotDto);
    });
  }

  private async find(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    segmentId: string,
  ): Promise<SegmentRow> {
    await requireProject(tx, orgId, projectId);
    const row = await tx.segment.findFirst({ where: { orgId, projectId, id: segmentId } });
    if (!row) throw new AppError('not_found', NOT_FOUND);
    return row;
  }

  /** Experiments that can still change what players get, and rules of active configs. */
  private async usage(
    tx: TransactionClient,
    orgId: string,
    segmentIds: string[],
  ): Promise<Map<string, { experiments: number; configRules: number }>> {
    const result = new Map<string, { experiments: number; configRules: number }>();
    if (segmentIds.length === 0) return result;
    const [experiments, rules] = await Promise.all([
      tx.experiment.groupBy({
        by: ['segmentId'],
        where: {
          orgId,
          segmentId: { in: segmentIds },
          status: { in: ['DRAFT', 'SCHEDULED', 'RUNNING'] },
        },
        _count: { _all: true },
      }),
      tx.remoteConfigRule.groupBy({
        by: ['segmentId'],
        where: { orgId, segmentId: { in: segmentIds }, config: { status: 'ACTIVE' } },
        _count: { _all: true },
      }),
    ]);
    for (const id of segmentIds) result.set(id, { experiments: 0, configRules: 0 });
    for (const e of experiments) {
      const entry = e.segmentId ? result.get(e.segmentId) : undefined;
      if (entry) entry.experiments = e._count._all;
    }
    for (const r of rules) {
      const entry = r.segmentId ? result.get(r.segmentId) : undefined;
      if (entry) entry.configRules = r._count._all;
    }
    return result;
  }
}

export function toEstimate(
  counts: { size: number; activeMatching: number; activePlayers: number },
  now: Date,
): SegmentEstimateDto {
  return {
    size: counts.size,
    activePlayers: counts.activePlayers,
    // Share of the last 30 days' players who are in the segment, so it never exceeds 100%.
    share: counts.activePlayers > 0 ? counts.activeMatching / counts.activePlayers : null,
    estimatedAt: now.toISOString(),
  };
}

function toDto(
  row: SegmentRow,
  usage: { experiments: number; configRules: number } | undefined,
): SegmentDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    definition: parseDefinition(row.definition),
    status: row.status,
    lastSize: row.lastSize,
    lastActivePlayers: row.lastActivePlayers,
    lastEstimatedAt: row.lastEstimatedAt?.toISOString() ?? null,
    usedBy: usage ?? { experiments: 0, configRules: 0 },
    createdById: row.createdById,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toSnapshotDto(row: Prisma.SegmentSnapshotGetPayload<object>): SegmentSnapshotDto {
  return {
    id: row.id,
    definition: parseDefinition(row.definition),
    size: row.size,
    takenById: row.takenById,
    takenAt: row.takenAt.toISOString(),
  };
}
