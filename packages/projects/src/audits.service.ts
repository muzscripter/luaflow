import { createHash } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  LuauBundleSchema,
  SeveritySchema,
  StudioSnapshotSchema,
  type AuditReportDto,
  type AuditRunDto,
  type FindingDto,
  type FindingListQuery,
  type FindingTransitionRequest,
  type GuardianTrendDto,
  type SeverityDto,
  type UploadFormat,
} from '@luaflow/contracts';
import {
  Prisma,
  withTenant,
  type AuditRun,
  type DatabaseClient,
  type FindingSeverity,
  type SourceKind,
  type TransactionClient,
} from '@luaflow/db';
import {
  ENGINE_VERSION,
  RULES,
  parseLuauFiles,
  parseRobloxXml,
  parseStudioSnapshot,
  runAudit,
  UnsupportedProjectError,
  type AuditReport,
  type Finding as EngineFinding,
  type ProjectSnapshot,
} from '@luaflow/guardian';
import { gameWhere, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import type { Authorizer } from './authorizer.js';
import { toAuditRunDto, toFindingDto } from './mappers.js';
import type { ProjectsService } from './projects.service.js';

export interface AuditUpload {
  /** `studio` is the JSON snapshot sent by the Studio plugin. */
  format: UploadFormat | 'studio';
  fileName: string;
  body: Buffer;
  /** "1" also queues an AI review of the riskiest scripts. */
  aiReview?: '0' | '1' | undefined;
}

/** Queues AI reviews; implemented by @luaflow/review. */
export interface AuditReviewer {
  assertCanRequest(ctx: MembershipContext, request: RequestMeta): Promise<void>;
  request(
    ctx: MembershipContext,
    input: {
      projectId: string;
      auditRunId: string;
      scripts: ProjectSnapshot['scripts'];
      findings: AuditReport['findings'];
    },
    request: RequestMeta,
  ): Promise<unknown>;
}

export interface AuditsServiceOptions {
  clock?: () => Date;
  reviewer?: AuditReviewer | null;
  /** Called after a run and its findings are saved; the host app starts audit agents from it. */
  onFinished?: (orgId: string, projectId: string, auditRunId: string) => Promise<void>;
}

const SOURCE_KIND: Record<AuditUpload['format'], SourceKind> = {
  studio: 'STUDIO_PLUGIN',
  rbxlx: 'RBXLX_UPLOAD',
  rbxmx: 'RBXMX_UPLOAD',
  'luau-bundle': 'ROJO_UPLOAD',
};

const ACTIVE = ['OPEN', 'ACKNOWLEDGED'] as const;
const MAX_EXCERPT = 2000;
const MAX_RUNS_LISTED = 50;
/** Finished audits shown on the trend chart. */
const TREND_RUNS = 30;

const emptySeverityCounts = (): Record<SeverityDto, number> =>
  Object.fromEntries(SeveritySchema.options.map((s) => [s, 0])) as Record<SeverityDto, number>;

const toSeverity = (s: EngineFinding['severity']) => s.toUpperCase() as FindingSeverity;
const toConfidence = (c: EngineFinding['confidence']) =>
  c.toUpperCase() as 'HIGH' | 'MEDIUM' | 'LOW';

function readJson(upload: AuditUpload, what: string): unknown {
  try {
    return JSON.parse(upload.body.toString('utf8'));
  } catch {
    throw new UnsupportedProjectError('malformed', `The ${what} could not be read.`);
  }
}

function parseUpload(upload: AuditUpload): ProjectSnapshot {
  if (upload.format === 'studio') {
    const parsed = StudioSnapshotSchema.safeParse(readJson(upload, 'snapshot from Studio'));
    if (!parsed.success) {
      throw new UnsupportedProjectError(
        'malformed',
        'The snapshot from Studio is not in the expected format. Update the shipLua plugin.',
      );
    }
    return parseStudioSnapshot(parsed.data);
  }
  if (upload.format === 'luau-bundle') {
    let json: unknown;
    try {
      json = JSON.parse(upload.body.toString('utf8'));
    } catch {
      throw new UnsupportedProjectError('malformed', 'The folder upload could not be read.');
    }
    const parsed = LuauBundleSchema.safeParse(json);
    if (!parsed.success) {
      throw new UnsupportedProjectError(
        'malformed',
        'The folder upload is not in the expected format.',
      );
    }
    return parseLuauFiles(parsed.data.files);
  }
  return parseRobloxXml(upload.body, upload.format);
}

export class AuditsService {
  private readonly clock: () => Date;
  private readonly reviewer: AuditReviewer | null;
  private readonly onFinished: AuditsServiceOptions['onFinished'];

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: Authorizer,
    private readonly projects: ProjectsService,
    options: AuditsServiceOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.reviewer = options.reviewer ?? null;
    this.onFinished = options.onFinished;
  }

  /**
   * Analyzes an uploaded export and records the run, its findings and their history.
   * The upload itself is not stored; only its hash, size and the derived findings are.
   */
  async runUpload(
    ctx: MembershipContext,
    projectId: string,
    upload: AuditUpload,
    request: RequestMeta,
  ): Promise<AuditReportDto> {
    await this.authorizer.assertAllowed(ctx, 'audit.run', {}, request);
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    await withTenant(this.db, orgId, (tx) => this.projects.find(tx, orgId, projectId));
    const wantsReview = upload.aiReview === '1';
    if (wantsReview) {
      if (!this.reviewer) {
        throw new AppError('conflict', 'AI review is not set up on this server.');
      }
      // Refuse before the work so the person sees why, instead of a check without its review.
      await this.reviewer.assertCanRequest(ctx, request);
    }

    const startedAt = this.clock();
    let snapshot: ProjectSnapshot;
    let report: AuditReport;
    try {
      snapshot = parseUpload(upload);
      report = runAudit(snapshot);
    } catch (error) {
      if (error instanceof UnsupportedProjectError) {
        await this.recordFailedRun(ctx, projectId, upload, error, startedAt, request);
        throw new AppError(
          error.code === 'too_large' ? 'payload_too_large' : 'unsupported_format',
          error.message,
        );
      }
      throw error;
    }

    const sha256 = createHash('sha256').update(upload.body).digest('hex');
    const runId = await withTenant(
      this.db,
      orgId,
      async (tx) => {
        // Serialize runs per project so finding upserts and resolution never interleave.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${projectId}, 0))`;
        const source = await tx.sourceSnapshot.create({
          data: {
            id: uuidv7(),
            orgId,
            projectId,
            kind: SOURCE_KIND[upload.format],
            fileName: upload.fileName,
            sha256,
            sizeBytes: BigInt(upload.body.length),
            scriptCount: snapshot.scripts.length,
            instanceCount: snapshot.instances.length,
            createdById: userId,
          },
        });
        const now = this.clock();
        const run = await tx.auditRun.create({
          data: {
            id: uuidv7(),
            orgId,
            projectId,
            trigger: 'MANUAL',
            status: 'RUNNING',
            ruleSetVersion: ENGINE_VERSION,
            sourceSnapshotId: source.id,
            requestedById: userId,
            startedAt,
          },
        });
        const { opened, resolved } = await this.applyFindings(
          tx,
          orgId,
          projectId,
          run.id,
          report,
          now,
        );
        await tx.auditRun.update({
          where: { id: run.id },
          data: {
            status: 'SUCCEEDED',
            findingsTotal: report.findings.length,
            findingsOpened: opened,
            findingsResolved: resolved,
            summary: {
              ...report.summary,
              ruleErrors: report.ruleErrors,
            } as unknown as Prisma.InputJsonObject,
            inventory: report.inventory as unknown as Prisma.InputJsonObject,
            warnings: report.warnings,
            durationMs: report.durationMs,
            finishedAt: now,
          },
        });
        await this.audit.record(
          {
            orgId,
            actor: { type: 'USER', userId },
            action: 'audit.run.completed',
            targetType: 'audit_run',
            targetId: run.id,
            metadata: { projectId, findings: report.findings.length, opened, resolved },
            request,
          },
          tx,
        );
        return run.id;
      },
      { timeoutMs: 60_000 },
    );
    if (wantsReview && this.reviewer) {
      await this.reviewer.request(
        ctx,
        { projectId, auditRunId: runId, scripts: snapshot.scripts, findings: report.findings },
        request,
      );
    }
    await this.onFinished?.(orgId, projectId, runId);
    return this.getReport(ctx, projectId, runId);
  }

  async listRuns(ctx: MembershipContext, projectId: string): Promise<AuditRunDto[]> {
    await this.authorizer.assertAllowed(ctx, 'finding.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.projects.find(tx, ctx.org.id, projectId);
      const runs = await tx.auditRun.findMany({
        where: { projectId },
        orderBy: { createdAt: 'desc' },
        take: MAX_RUNS_LISTED,
        include: { sourceSnapshot: true },
      });
      const people = await this.peopleFor(runs);
      return runs.map((run) => toAuditRunDto(run, people.get(run.requestedById ?? '') ?? null));
    });
  }

  /** Findings per finished audit plus what is open now. Counts only; nothing is projected. */
  async trend(ctx: MembershipContext, projectId: string): Promise<GuardianTrendDto> {
    await this.authorizer.assertAllowed(ctx, 'finding.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.projects.find(tx, ctx.org.id, projectId);
      const [runs, byCategory, bySeverity] = await Promise.all([
        tx.auditRun.findMany({
          where: { projectId, status: 'SUCCEEDED' },
          orderBy: { createdAt: 'desc' },
          take: TREND_RUNS,
          include: { sourceSnapshot: { select: { scriptCount: true } } },
        }),
        tx.finding.groupBy({
          by: ['category'],
          where: { projectId, status: { in: ['OPEN', 'ACKNOWLEDGED'] } },
          _count: { _all: true },
        }),
        tx.finding.groupBy({
          by: ['severity'],
          where: { projectId, status: { in: ['OPEN', 'ACKNOWLEDGED'] } },
          _count: { _all: true },
        }),
      ]);
      return {
        runs: runs.reverse().map((run) => {
          const summary = run.summary as AuditReportDto['summary'];
          const counts = emptySeverityCounts();
          for (const [severity, count] of Object.entries(summary?.bySeverity ?? {})) {
            counts[severity.toUpperCase() as SeverityDto] = count;
          }
          return {
            id: run.id,
            createdAt: run.createdAt.toISOString(),
            total: summary?.total ?? run.findingsTotal,
            bySeverity: counts,
            scriptCount: run.sourceSnapshot?.scriptCount ?? null,
          };
        }),
        openByCategory: byCategory
          .map((row) => ({ category: row.category, count: row._count._all }))
          .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category)),
        openBySeverity: bySeverity.reduce((acc, row) => {
          acc[row.severity] = row._count._all;
          return acc;
        }, emptySeverityCounts()),
      };
    });
  }

  /** Most recent runs across every project in the workspace. */
  async listRecentRuns(ctx: MembershipContext, limit: number): Promise<AuditRunDto[]> {
    await this.authorizer.assertAllowed(ctx, 'finding.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      const runs = await tx.auditRun.findMany({
        where: { orgId: ctx.org.id, ...gameWhere(ctx) },
        orderBy: { createdAt: 'desc' },
        take: Math.min(Math.max(limit, 1), MAX_RUNS_LISTED),
        include: { sourceSnapshot: true },
      });
      const people = await this.peopleFor(runs);
      return runs.map((run) => toAuditRunDto(run, people.get(run.requestedById ?? '') ?? null));
    });
  }

  async getReport(
    ctx: MembershipContext,
    projectId: string,
    runId: string,
  ): Promise<AuditReportDto> {
    await this.authorizer.assertAllowed(ctx, 'finding.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.projects.find(tx, ctx.org.id, projectId);
      const run = await tx.auditRun.findFirst({
        where: { id: runId, projectId },
        include: { sourceSnapshot: true },
      });
      if (!run) {
        throw new AppError('not_found', 'Audit not found.');
      }
      const occurrences = await tx.findingOccurrence.findMany({
        where: { auditRunId: run.id },
        include: { finding: true },
      });
      const evidence = await tx.findingEvidence.findMany({ where: { auditRunId: run.id } });
      const evidenceByFinding = new Map(evidence.map((e) => [e.findingId, e]));
      const findings = occurrences
        .map((o) => toFindingDto(o.finding, evidenceByFinding.get(o.findingId) ?? null))
        .sort(compareFindings);
      const people = await this.peopleFor([run]);
      const summary = run.summary as
        (AuditReportDto['summary'] & { ruleErrors?: AuditReportDto['ruleErrors'] }) | null;
      return {
        run: toAuditRunDto(run, people.get(run.requestedById ?? '') ?? null),
        summary: summary
          ? {
              bySeverity: summary.bySeverity,
              byCategory: summary.byCategory,
              total: summary.total,
              highestSeverity: summary.highestSeverity,
            }
          : null,
        inventory: (run.inventory as AuditReportDto['inventory']) ?? null,
        warnings: (run.warnings as string[] | null) ?? [],
        ruleErrors: summary?.ruleErrors ?? [],
        rules: RULES.map(({ id, title, category, description }) => ({
          id,
          title,
          category,
          description,
        })),
        findings,
      };
    });
  }

  async listFindings(
    ctx: MembershipContext,
    projectId: string,
    query: FindingListQuery,
  ): Promise<FindingDto[]> {
    await this.authorizer.assertAllowed(ctx, 'finding.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.projects.find(tx, ctx.org.id, projectId);
      const findings = await tx.finding.findMany({
        where: {
          projectId,
          ...(query.status === 'active'
            ? { status: { in: [...ACTIVE] } }
            : { status: query.status }),
          ...(query.severity ? { severity: query.severity } : {}),
          ...(query.category ? { category: query.category } : {}),
        },
        take: 500,
      });
      const latestEvidence = await tx.findingEvidence.findMany({
        where: { findingId: { in: findings.map((f) => f.id) } },
        orderBy: { id: 'desc' },
      });
      const byFinding = new Map<string, (typeof latestEvidence)[number]>();
      for (const e of latestEvidence) {
        if (!byFinding.has(e.findingId)) {
          byFinding.set(e.findingId, e);
        }
      }
      return findings
        .map((f) => toFindingDto(f, byFinding.get(f.id) ?? null))
        .sort(compareFindings);
    });
  }

  async transitionFinding(
    ctx: MembershipContext,
    findingId: string,
    input: FindingTransitionRequest,
    request: RequestMeta,
  ): Promise<FindingDto> {
    await this.authorizer.assertAllowed(ctx, 'finding.transition', {}, request);
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    return withTenant(this.db, orgId, async (tx) => {
      const finding = await tx.finding.findFirst({
        where: { id: findingId, orgId, ...gameWhere(ctx) },
      });
      if (!finding) {
        throw new AppError('not_found', 'Finding not found.');
      }
      if (finding.status === input.toStatus) {
        throw new AppError('conflict', 'The finding already has that status.');
      }
      if (finding.status === 'RESOLVED') {
        throw new AppError(
          'conflict',
          'Resolved findings reopen automatically if a later audit sees them again.',
        );
      }
      // Optimistic check: only update if nobody changed the status in the meantime.
      const updated = await tx.finding.updateMany({
        where: { id: finding.id, status: finding.status },
        data: { status: input.toStatus },
      });
      if (updated.count === 0) {
        throw new AppError(
          'conflict',
          'The finding was changed by someone else. Reload and try again.',
        );
      }
      await tx.findingStatusChange.create({
        data: {
          id: uuidv7(),
          orgId,
          findingId: finding.id,
          fromStatus: finding.status,
          toStatus: input.toStatus,
          actorType: 'USER',
          actorUserId: userId,
          note: input.note ?? null,
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId },
          action: 'finding.status_changed',
          targetType: 'finding',
          targetId: finding.id,
          metadata: { from: finding.status, to: input.toStatus },
          request,
        },
        tx,
      );
      const fresh = await tx.finding.findUniqueOrThrow({ where: { id: finding.id } });
      const evidence = await tx.findingEvidence.findFirst({
        where: { findingId: finding.id },
        orderBy: { id: 'desc' },
      });
      return toFindingDto(fresh, evidence);
    });
  }

  private async applyFindings(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    runId: string,
    report: AuditReport,
    now: Date,
  ): Promise<{ opened: number; resolved: number }> {
    const existing = await tx.finding.findMany({ where: { projectId } });
    const byFingerprint = new Map(existing.map((f) => [f.fingerprint, f]));
    const seen = new Set<string>();
    let opened = 0;

    for (const item of report.findings) {
      seen.add(item.fingerprint);
      const current = byFingerprint.get(item.fingerprint);
      const data = {
        ruleVersion: item.ruleVersion,
        category: item.category,
        severity: toSeverity(item.severity),
        confidence: toConfidence(item.confidence),
        title: item.title.slice(0, 200),
        description: item.message,
        impact: item.impact,
        recommendation: item.recommendation as unknown as Prisma.InputJsonObject,
        scriptPath: item.location?.scriptPath.slice(0, 500) ?? null,
        line: item.location?.line ?? null,
        lastSeenAt: now,
      };
      let findingId: string;
      if (!current) {
        findingId = uuidv7();
        opened++;
        await tx.finding.create({
          data: {
            id: findingId,
            orgId,
            projectId,
            fingerprint: item.fingerprint,
            ruleId: item.ruleId,
            firstSeenAt: now,
            ...data,
          },
        });
      } else {
        findingId = current.id;
        const reopen = current.status === 'RESOLVED';
        if (reopen) {
          opened++;
        }
        await tx.finding.update({
          where: { id: current.id },
          data: { ...data, ...(reopen ? { status: 'OPEN', resolvedAt: null } : {}) },
        });
        if (reopen) {
          await tx.findingStatusChange.create({
            data: {
              id: uuidv7(),
              orgId,
              findingId,
              fromStatus: 'RESOLVED',
              toStatus: 'OPEN',
              actorType: 'SYSTEM',
              note: 'Seen again by a later audit.',
            },
          });
        }
      }
      await tx.findingOccurrence.create({ data: { orgId, findingId, auditRunId: runId } });
      const excerpt = item.snippet?.lines.join('\n').slice(0, MAX_EXCERPT) ?? null;
      await tx.findingEvidence.create({
        data: {
          id: uuidv7(),
          orgId,
          findingId,
          auditRunId: runId,
          kind: item.location ? 'SOURCE_LOCATION' : 'ABSENCE',
          subject: (item.location?.scriptPath ?? 'project').slice(0, 500),
          lineStart: item.snippet?.startLine ?? null,
          lineEnd: item.snippet ? item.snippet.startLine + item.snippet.lines.length - 1 : null,
          excerpt,
        },
      });
    }

    const toResolve = existing.filter(
      (f) => !seen.has(f.fingerprint) && (ACTIVE as readonly string[]).includes(f.status),
    );
    for (const finding of toResolve) {
      await tx.finding.update({
        where: { id: finding.id },
        data: { status: 'RESOLVED', resolvedAt: now },
      });
      await tx.findingStatusChange.create({
        data: {
          id: uuidv7(),
          orgId,
          findingId: finding.id,
          fromStatus: finding.status,
          toStatus: 'RESOLVED',
          actorType: 'SYSTEM',
          note: 'Not present in the latest audit.',
        },
      });
    }
    return { opened, resolved: toResolve.length };
  }

  private async recordFailedRun(
    ctx: MembershipContext,
    projectId: string,
    upload: AuditUpload,
    error: UnsupportedProjectError,
    startedAt: Date,
    request: RequestMeta,
  ): Promise<void> {
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const run = await tx.auditRun.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          trigger: 'MANUAL',
          status: 'FAILED',
          ruleSetVersion: ENGINE_VERSION,
          requestedById: ctx.membership.userId,
          errorCode: error.code,
          errorMessage: error.message.slice(0, 1000),
          startedAt,
          finishedAt: this.clock(),
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'audit.run.failed',
          outcome: 'failure',
          targetType: 'audit_run',
          targetId: run.id,
          metadata: { projectId, reason: error.code, format: upload.format },
          request,
        },
        tx,
      );
    });
  }

  private async peopleFor(runs: Pick<AuditRun, 'requestedById'>[]) {
    // users is not a tenant table; names are only shown for runs this org can already see.
    const ids = [
      ...new Set(runs.map((r) => r.requestedById).filter((id): id is string => id !== null)),
    ];
    const users = ids.length
      ? await this.db.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, displayName: true },
        })
      : [];
    return new Map(users.map((u) => [u.id, u]));
  }
}

const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };

function compareFindings(a: FindingDto, b: FindingDto): number {
  return (
    (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9) ||
    (a.scriptPath ?? '').localeCompare(b.scriptPath ?? '') ||
    (a.line ?? 0) - (b.line ?? 0)
  );
}
