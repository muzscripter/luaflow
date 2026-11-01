import type { AuditAction, AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  ExperimentMetricSchema,
  type ExperimentDto,
  type ExperimentMetric,
  type ExperimentPlanDto,
  type ExperimentPlanRequest,
  type ExperimentResultsDto,
  type ExperimentStatusDto,
  type SaveExperimentRequest,
} from '@luaflow/contracts';
import {
  isUniqueViolation,
  Prisma,
  withTenant,
  type DatabaseClient,
  type TransactionClient,
} from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { z } from 'zod';
import {
  requireProject,
  requireUsableSegment,
  userActor,
  userNames,
  type ExperimentationAuthorizer,
  type ServiceOptions,
} from './access.js';
import { orderVariants } from './assignment.js';
import { checkValue, type ConfigConstraints } from './config-values.js';
import { computeResults, type VariantAggregate } from './results.js';
import { estimatePlan, loadBaseline } from './plan.js';
import type { PlanFeatureGate } from '../plan-gate.js';

type ExperimentRow = Prisma.ExperimentGetPayload<{
  include: { variants: true; segment: { select: { id: true; name: true } } };
}>;

export type TransitionAction = 'schedule' | 'start' | 'stop' | 'cancel' | 'archive';
type Status = ExperimentStatusDto;

/**
 * The experiment state machine. Anything not listed is refused. Every transition is made by a
 * person with `experiment.launch` (human-only in policy) and audited.
 */
export const TRANSITIONS: Record<TransitionAction, { from: readonly Status[]; to: Status }> = {
  schedule: { from: ['DRAFT'], to: 'SCHEDULED' },
  start: { from: ['DRAFT', 'SCHEDULED'], to: 'RUNNING' },
  stop: { from: ['RUNNING'], to: 'COMPLETED' },
  cancel: { from: ['DRAFT', 'SCHEDULED', 'RUNNING'], to: 'CANCELED' },
  archive: { from: ['COMPLETED', 'CANCELED'], to: 'ARCHIVED' },
};

const AUDIT_FOR: Record<TransitionAction, AuditAction> = {
  schedule: 'experiment.scheduled',
  start: 'experiment.started',
  stop: 'experiment.stopped',
  cancel: 'experiment.canceled',
  archive: 'experiment.archived',
};

export function nextStatus(current: Status, action: TransitionAction): Status | null {
  const rule = TRANSITIONS[action];
  return rule.from.includes(current) ? rule.to : null;
}

const NOT_FOUND = 'Experiment not found.';
/** AI drafts waiting per experience, so an agent cannot flood the list. */
export const MAX_PENDING_PROPOSALS = 20;
const INCLUDE = {
  variants: true,
  segment: { select: { id: true, name: true } },
} as const;

const MetricList = z.array(ExperimentMetricSchema);

export class ExperimentsService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: ExperimentationAuthorizer,
    private readonly audit: AuditLogService,
    /** The plan's A/B test limit. AI drafts count once a person accepts them. */
    private readonly gate: PlanFeatureGate,
    private readonly options: ServiceOptions = {},
  ) {}

  /** Tests that count against the plan: accepted and not archived. */
  private assertRoomForTest(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
  ): Promise<void> {
    return this.gate.assertCanAdd(tx, {
      orgId,
      feature: 'experiments',
      count: (per) =>
        tx.experiment.count({
          where: {
            orgId,
            proposalPending: false,
            status: { not: 'ARCHIVED' },
            ...(per === 'game' ? { projectId } : {}),
          },
        }),
    });
  }

  private now() {
    return this.options.clock?.() ?? new Date();
  }

  async list(
    ctx: MembershipContext,
    projectId: string,
    query: { status: Status | 'ALL'; q?: string | undefined },
  ): Promise<ExperimentDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await requireProject(tx, orgId, projectId);
      const q = query.q?.trim();
      const rows = await tx.experiment.findMany({
        where: {
          orgId,
          projectId,
          ...(query.status === 'ALL' ? {} : { status: query.status }),
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: 'insensitive' } },
                  { key: { contains: q, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: INCLUDE,
        orderBy: { updatedAt: 'desc' },
        take: 200,
      });
      return this.toDtos(tx, orgId, rows);
    });
  }

  async get(ctx: MembershipContext, projectId: string, experimentId: string) {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const row = await this.find(tx, orgId, projectId, experimentId);
      const [dto] = await this.toDtos(tx, orgId, [row]);
      return dto as ExperimentDto;
    });
  }

  async create(
    ctx: MembershipContext,
    projectId: string,
    input: SaveExperimentRequest,
    request: RequestMeta,
    /** Set when an AI drafts it: it then waits for a person to accept it. */
    proposal?: { proposedBy: string; playbookRef: string | null },
  ): Promise<ExperimentDto> {
    await this.authorizer.assertAllowed(ctx, 'experiment.manage', {}, request);
    checkDates(input);
    const orgId = ctx.org.id;
    try {
      return await withTenant(this.db, orgId, async (tx) => {
        await requireProject(tx, orgId, projectId);
        if (proposal) {
          const pending = await tx.experiment.count({
            where: { orgId, projectId, proposalPending: true },
          });
          if (pending >= MAX_PENDING_PROPOSALS) {
            throw new AppError(
              'conflict',
              `This experience already has ${MAX_PENDING_PROPOSALS} AI-drafted tests waiting. Accept or dismiss some first.`,
            );
          }
        }
        if (!proposal) await this.assertRoomForTest(tx, orgId, projectId);
        if (input.segmentId) {
          await requireUsableSegment(tx, orgId, projectId, input.segmentId, 'segmentId');
        }
        await checkVariantValues(tx, orgId, projectId, input.key, input.variants);
        const id = uuidv7();
        await tx.experiment.create({
          data: {
            id,
            orgId,
            projectId,
            ...fields(input),
            ...(proposal
              ? {
                  proposedBy: proposal.proposedBy.slice(0, 100),
                  proposalPending: true,
                  playbookRef: proposal.playbookRef,
                }
              : {}),
            createdById: ctx.membership.userId,
          },
        });
        await this.writeVariants(tx, orgId, id, input.variants);
        await this.record(
          tx,
          ctx,
          'experiment.created',
          id,
          { projectId, key: input.key, proposedBy: proposal?.proposedBy.slice(0, 100) ?? null },
          request,
        );
        const row = await this.find(tx, orgId, projectId, id);
        const [dto] = await this.toDtos(tx, orgId, [row]);
        return dto as ExperimentDto;
      });
    } catch (error) {
      throw keyConflict(error);
    }
  }

  /** Editable only before launch; a running test keeps its definition so results stay valid. */
  async update(
    ctx: MembershipContext,
    projectId: string,
    experimentId: string,
    input: SaveExperimentRequest,
    request: RequestMeta,
  ): Promise<ExperimentDto> {
    await this.authorizer.assertAllowed(ctx, 'experiment.manage', {}, request);
    checkDates(input);
    const orgId = ctx.org.id;
    try {
      return await withTenant(this.db, orgId, async (tx) => {
        const existing = await this.find(tx, orgId, projectId, experimentId);
        if (existing.status !== 'DRAFT' && existing.status !== 'SCHEDULED') {
          throw new AppError('conflict', 'Only draft or scheduled experiments can be edited.');
        }
        if (input.segmentId && input.segmentId !== existing.segmentId) {
          await requireUsableSegment(tx, orgId, projectId, input.segmentId, 'segmentId');
        }
        await checkVariantValues(tx, orgId, projectId, input.key, input.variants);
        const updated = await tx.experiment.updateMany({
          where: { orgId, id: existing.id, status: existing.status },
          data: fields(input),
        });
        if (updated.count !== 1) {
          throw new AppError('conflict', 'The experiment changed while saving. Reload and retry.');
        }
        await tx.experimentVariant.deleteMany({ where: { orgId, experimentId: existing.id } });
        await this.writeVariants(tx, orgId, existing.id, input.variants);
        await this.record(
          tx,
          ctx,
          'experiment.updated',
          existing.id,
          { projectId, key: input.key, status: existing.status },
          request,
        );
        const row = await this.find(tx, orgId, projectId, existing.id);
        const [dto] = await this.toDtos(tx, orgId, [row]);
        return dto as ExperimentDto;
      });
    } catch (error) {
      throw keyConflict(error);
    }
  }

  async transition(
    ctx: MembershipContext,
    projectId: string,
    experimentId: string,
    input: { action: TransitionAction; note?: string | undefined },
    request: RequestMeta,
  ): Promise<ExperimentDto> {
    await this.authorizer.assertAllowed(ctx, 'experiment.launch', {}, request);
    const orgId = ctx.org.id;
    const now = this.now();
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, orgId, projectId, experimentId);
      const to = nextStatus(existing.status, input.action);
      if (!to) {
        throw new AppError(
          'conflict',
          `A ${existing.status.toLowerCase()} experiment cannot ${input.action}.`,
        );
      }
      if (existing.proposalPending && (input.action === 'schedule' || input.action === 'start')) {
        throw new AppError(
          'conflict',
          'An AI drafted this test. Review and accept it before scheduling or starting it.',
        );
      }
      const data: Prisma.ExperimentUpdateManyMutationInput = { status: to };
      if (input.action === 'schedule') {
        if (!existing.plannedStartAt || existing.plannedStartAt <= now) {
          throw new AppError('validation_failed', 'Set a planned start in the future first.', [
            { path: 'plannedStartAt', message: 'Required, in the future' },
          ]);
        }
        // Scheduling is the approval; starting at the planned time needs a worker sweep that
        // calls transition('start') on the approver's behalf (not built yet).
        data.approvedById = ctx.membership.userId;
        data.approvedAt = now;
      }
      if (input.action === 'start') {
        if (existing.plannedEndAt && existing.plannedEndAt <= now) {
          throw new AppError(
            'validation_failed',
            'The planned end is in the past. Edit it first.',
            [{ path: 'plannedEndAt', message: 'Must be in the future' }],
          );
        }
        const clash = await tx.experiment.findFirst({
          where: {
            orgId,
            projectId,
            key: existing.key,
            status: 'RUNNING',
            id: { not: existing.id },
          },
          select: { id: true },
        });
        if (clash) {
          throw new AppError('conflict', 'Another experiment with this key is already running.');
        }
        await checkVariantValues(
          tx,
          orgId,
          projectId,
          existing.key,
          existing.variants.map((v) => ({ key: v.key, value: v.value })),
        );
        data.startedAt = now;
        data.approvedById = ctx.membership.userId;
        data.approvedAt = now;
        // Later: when the experience opts into Roblox Experiments sync, create and start the
        // matching Roblox experiment here (POST .../experiments/{id}:start) behind this approval.
      }
      if (input.action === 'stop' || (input.action === 'cancel' && existing.status === 'RUNNING')) {
        data.endedAt = now;
        // Later: Roblox Experiments sync would call :complete (without a variant) here.
      }
      const updated = await tx.experiment.updateMany({
        where: { orgId, id: existing.id, status: existing.status },
        data,
      });
      if (updated.count !== 1) {
        throw new AppError('conflict', 'The experiment changed meanwhile. Reload and retry.');
      }
      await this.record(
        tx,
        ctx,
        AUDIT_FOR[input.action],
        existing.id,
        {
          projectId,
          key: existing.key,
          from: existing.status,
          to,
          note: input.note ? input.note.slice(0, 200) : null,
        },
        request,
      );
      const row = await this.find(tx, orgId, projectId, existing.id);
      const [dto] = await this.toDtos(tx, orgId, [row]);
      return dto as ExperimentDto;
    });
  }

  /**
   * Records what the team decided after a completed test. It does not change any live value:
   * shipping a variant means publishing it as the remote config default, a separate approval.
   */
  async decide(
    ctx: MembershipContext,
    projectId: string,
    experimentId: string,
    input: {
      decision: 'SHIP_VARIANT' | 'KEEP_CONTROL' | 'INCONCLUSIVE';
      variantKey: string | null;
      note: string | null;
    },
    request: RequestMeta,
  ): Promise<ExperimentDto> {
    await this.authorizer.assertAllowed(ctx, 'experiment.launch', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, orgId, projectId, experimentId);
      if (existing.status !== 'COMPLETED') {
        throw new AppError('conflict', 'Decide once the experiment has been stopped.');
      }
      let variantKey: string | null = null;
      if (input.decision === 'SHIP_VARIANT') {
        const variant = existing.variants.find((v) => v.key === input.variantKey);
        if (!variant || variant.isControl) {
          throw new AppError('validation_failed', 'Pick the variant to ship.', [
            { path: 'variantKey', message: 'Must be one of the non-control variants' },
          ]);
        }
        variantKey = variant.key;
      }
      await tx.experiment.update({
        where: { id: existing.id },
        data: { decision: input.decision, decisionVariant: variantKey, decisionNote: input.note },
      });
      await this.record(
        tx,
        ctx,
        'experiment.decided',
        existing.id,
        { projectId, decision: input.decision, variantKey },
        request,
      );
      const row = await this.find(tx, orgId, projectId, existing.id);
      const [dto] = await this.toDtos(tx, orgId, [row]);
      return dto as ExperimentDto;
    });
  }

  /**
   * A person accepts an AI draft: it becomes an ordinary draft they own. Starting it is still a
   * separate step with `experiment.launch`.
   */
  async acceptProposal(
    ctx: MembershipContext,
    projectId: string,
    experimentId: string,
    request: RequestMeta,
  ): Promise<ExperimentDto> {
    await this.authorizer.assertAllowed(ctx, 'experiment.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, orgId, projectId, experimentId);
      if (existing.proposalPending) await this.assertRoomForTest(tx, orgId, projectId);
      const updated = await tx.experiment.updateMany({
        where: { orgId, id: existing.id, proposalPending: true },
        data: { proposalPending: false },
      });
      if (updated.count !== 1) {
        throw new AppError('conflict', 'This test is not waiting to be accepted.');
      }
      await this.record(
        tx,
        ctx,
        'experiment.proposal_accepted',
        existing.id,
        { projectId, key: existing.key },
        request,
      );
      const row = await this.find(tx, orgId, projectId, existing.id);
      const [dto] = await this.toDtos(tx, orgId, [row]);
      return dto as ExperimentDto;
    });
  }

  /** Dismissing an AI draft deletes it: it never reached players, so there is nothing to keep. */
  async dismissProposal(
    ctx: MembershipContext,
    projectId: string,
    experimentId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'experiment.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, orgId, projectId, experimentId);
      const removed = await tx.experiment.deleteMany({
        where: { orgId, id: existing.id, proposalPending: true, status: 'DRAFT' },
      });
      if (removed.count !== 1) {
        throw new AppError('conflict', 'This test is not waiting to be accepted.');
      }
      await this.record(
        tx,
        ctx,
        'experiment.proposal_dismissed',
        existing.id,
        { projectId, key: existing.key, proposedBy: existing.proposedBy },
        request,
      );
    });
  }

  /** How many players and days a test would need, from the last 28 days of SDK data. */
  async plan(
    ctx: MembershipContext,
    projectId: string,
    input: ExperimentPlanRequest,
  ): Promise<ExperimentPlanDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const now = this.now();
    return withTenant(this.db, orgId, async (tx) => {
      await requireProject(tx, orgId, projectId);
      return estimatePlan(input, await loadBaseline(tx, orgId, projectId, now));
    });
  }

  async results(
    ctx: MembershipContext,
    projectId: string,
    experimentId: string,
  ): Promise<ExperimentResultsDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const now = this.now();
    return withTenant(this.db, orgId, async (tx) => {
      const row = await this.find(tx, orgId, projectId, experimentId);
      // Results freeze when the test stops: later activity is not attributed to it.
      const horizon = row.endedAt && row.endedAt < now ? row.endedAt : now;
      const aggregates = await loadAggregates(tx, orgId, projectId, row.id, horizon);
      return computeResults(
        {
          id: row.id,
          status: row.status,
          primaryMetric: parseMetric(row.primaryMetric),
          guardrailMetrics: MetricList.catch([]).parse(row.guardrailMetrics),
          plannedMde: row.plannedMde,
          variants: orderVariants(row.variants),
          startedAt: row.startedAt,
          endedAt: row.endedAt,
        },
        aggregates,
        now,
      );
    });
  }

  private async find(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    experimentId: string,
  ): Promise<ExperimentRow> {
    await requireProject(tx, orgId, projectId);
    const row = await tx.experiment.findFirst({
      where: { orgId, projectId, id: experimentId },
      include: INCLUDE,
    });
    if (!row) throw new AppError('not_found', NOT_FOUND);
    return row;
  }

  private async writeVariants(
    tx: TransactionClient,
    orgId: string,
    experimentId: string,
    variants: SaveExperimentRequest['variants'],
  ) {
    await tx.experimentVariant.createMany({
      data: variants.map((v) => ({
        id: uuidv7(),
        orgId,
        experimentId,
        key: v.key,
        name: v.name,
        isControl: v.isControl,
        allocation: v.allocation,
        value: v.value as Prisma.InputJsonValue,
      })),
    });
  }

  private async record(
    tx: TransactionClient,
    ctx: MembershipContext,
    action: AuditAction,
    targetId: string,
    metadata: Record<string, string | number | boolean | null>,
    request: RequestMeta,
  ) {
    await this.audit.record(
      {
        orgId: ctx.org.id,
        actor: userActor(ctx),
        action,
        targetType: 'experiment',
        targetId,
        metadata,
        request,
      },
      tx,
    );
  }

  private async toDtos(
    tx: TransactionClient,
    orgId: string,
    rows: ExperimentRow[],
  ): Promise<ExperimentDto[]> {
    if (rows.length === 0) return [];
    const [names, exposures] = await Promise.all([
      userNames(
        tx,
        rows.map((r) => r.approvedById),
      ),
      tx.experimentExposure.groupBy({
        by: ['experimentId'],
        where: { orgId, experimentId: { in: rows.map((r) => r.id) } },
        _count: { _all: true },
      }),
    ]);
    const counts = new Map(exposures.map((e) => [e.experimentId, e._count._all]));
    return rows.map((row) => ({
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
      hypothesis: row.hypothesis,
      status: row.status,
      targetBuild: row.targetBuild,
      segment: row.segment,
      enrollmentPercent: row.enrollmentPercent,
      primaryMetric: parseMetric(row.primaryMetric),
      guardrailMetrics: MetricList.catch([]).parse(row.guardrailMetrics),
      plannedMde: row.plannedMde,
      plannedStartAt: row.plannedStartAt?.toISOString() ?? null,
      plannedEndAt: row.plannedEndAt?.toISOString() ?? null,
      startedAt: row.startedAt?.toISOString() ?? null,
      endedAt: row.endedAt?.toISOString() ?? null,
      approvedBy: row.approvedById ? (names.get(row.approvedById) ?? 'Former member') : null,
      decision: row.decision,
      decisionVariant: row.decisionVariant,
      decisionNote: row.decisionNote,
      variants: orderVariants(row.variants).map((v) => ({
        key: v.key,
        name: v.name,
        isControl: v.isControl,
        allocation: v.allocation,
        value: v.value,
      })),
      exposures: counts.get(row.id) ?? 0,
      proposedBy: row.proposedBy,
      proposalPending: row.proposalPending,
      playbookRef: row.playbookRef,
      createdById: row.createdById,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }
}

function parseMetric(value: string): ExperimentMetric {
  const parsed = ExperimentMetricSchema.safeParse(value);
  if (!parsed.success) throw new AppError('internal', 'A stored experiment could not be read.');
  return parsed.data;
}

function fields(input: SaveExperimentRequest) {
  return {
    key: input.key,
    name: input.name,
    description: input.description,
    hypothesis: input.hypothesis,
    targetBuild: input.targetBuild,
    segmentId: input.segmentId,
    enrollmentPercent: input.enrollmentPercent,
    primaryMetric: input.primaryMetric,
    guardrailMetrics: input.guardrailMetrics,
    plannedMde: input.plannedMde,
    plannedStartAt: input.plannedStartAt ? new Date(input.plannedStartAt) : null,
    plannedEndAt: input.plannedEndAt ? new Date(input.plannedEndAt) : null,
  };
}

function checkDates(input: SaveExperimentRequest) {
  if (
    input.plannedStartAt &&
    input.plannedEndAt &&
    Date.parse(input.plannedEndAt) <= Date.parse(input.plannedStartAt)
  ) {
    throw new AppError('validation_failed', 'The planned end must be after the planned start.', [
      { path: 'plannedEndAt', message: 'Must be after the start' },
    ]);
  }
}

function keyConflict(error: unknown): unknown {
  if (isUniqueViolation(error)) {
    return new AppError('conflict', 'This experience already has an experiment with that key.');
  }
  return error;
}

/**
 * Variants override the remote config with the same key, so their values must fit its type.
 * Experiments on a key with no config are allowed (the game reads the value directly).
 */
export async function checkVariantValues(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  key: string,
  variants: readonly { key: string; value: unknown }[],
) {
  const config = await tx.remoteConfig.findFirst({
    where: { orgId, projectId, key, status: 'ACTIVE' },
    select: { valueType: true, constraints: true },
  });
  if (!config) return;
  const constraints = (config.constraints ?? null) as ConfigConstraints | null;
  variants.forEach((v, i) =>
    checkValue(config.valueType, constraints, v.value, `variants.${i}.value`),
  );
}

interface AggregateRow {
  variant_key: string;
  exposed: number;
  d1_n: number;
  d1_x: number;
  d7_n: number;
  d7_x: number;
  sessions_sum: number;
  sessions_sq: number;
  playtime_sum: number;
  playtime_sq: number;
  robux_sum: number;
  robux_sq: number;
  payers: number;
  errors: number;
}

/**
 * Per-variant sums over exposed players. Activity counts from the player's exposure day (UTC)
 * up to `horizon`; Dn retention only counts players whose day n is over, and means "active on
 * exposure day + n". Error rate = players with at least one LIVE error event after exposure.
 */
export async function loadAggregates(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  experimentId: string,
  horizon: Date,
): Promise<VariantAggregate[]> {
  const horizonDay = horizon.toISOString().slice(0, 10);
  const rows = await tx.$queryRaw<AggregateRow[]>(Prisma.sql`
    WITH x AS (
      SELECT ee.variant_key, ee.player_key, ee.first_exposed_at,
             (ee.first_exposed_at AT TIME ZONE 'UTC')::date AS d0
      FROM experiment_exposures ee
      WHERE ee.org_id = ${orgId}::uuid AND ee.experiment_id = ${experimentId}::uuid
        AND ee.project_id = ${projectId}::uuid AND ee.first_exposed_at <= ${horizon}::timestamptz
    ),
    m AS (
      SELECT x.variant_key, x.player_key, x.first_exposed_at, x.d0,
             COALESCE(SUM(pd.sessions), 0)::float8 AS sessions,
             COALESCE(SUM(pd.playtime_seconds), 0)::float8 AS playtime,
             COALESCE(SUM(pd.robux_spent), 0)::float8 AS robux,
             COALESCE(BOOL_OR(pd.day = x.d0 + 1), false) AS r1,
             COALESCE(BOOL_OR(pd.day = x.d0 + 7), false) AS r7
      FROM x
      LEFT JOIN analytics_player_days pd
        ON pd.org_id = ${orgId}::uuid AND pd.project_id = ${projectId}::uuid
       AND pd.player_key = x.player_key AND pd.day >= x.d0 AND pd.day <= ${horizonDay}::date
      GROUP BY x.variant_key, x.player_key, x.first_exposed_at, x.d0
    )
    SELECT m.variant_key,
           COUNT(*)::int AS exposed,
           COUNT(*) FILTER (WHERE m.d0 + 1 < ${horizonDay}::date)::int AS d1_n,
           COUNT(*) FILTER (WHERE m.d0 + 1 < ${horizonDay}::date AND m.r1)::int AS d1_x,
           COUNT(*) FILTER (WHERE m.d0 + 7 < ${horizonDay}::date)::int AS d7_n,
           COUNT(*) FILTER (WHERE m.d0 + 7 < ${horizonDay}::date AND m.r7)::int AS d7_x,
           SUM(m.sessions)::float8 AS sessions_sum,
           SUM(m.sessions * m.sessions)::float8 AS sessions_sq,
           SUM(m.playtime)::float8 AS playtime_sum,
           SUM(m.playtime * m.playtime)::float8 AS playtime_sq,
           SUM(m.robux)::float8 AS robux_sum,
           SUM(m.robux * m.robux)::float8 AS robux_sq,
           COUNT(*) FILTER (WHERE m.robux > 0)::int AS payers,
           COUNT(*) FILTER (WHERE EXISTS (
             SELECT 1 FROM analytics_events ev
             WHERE ev.org_id = ${orgId}::uuid AND ev.project_id = ${projectId}::uuid
               AND ev.environment = 'LIVE' AND ev.category = 'error'
               AND ev.player_key = m.player_key
               AND ev.occurred_at >= m.first_exposed_at AND ev.occurred_at <= ${horizon}::timestamptz
           ))::int AS errors
    FROM m GROUP BY m.variant_key`);
  return rows.map((r) => ({
    variantKey: r.variant_key,
    exposed: r.exposed,
    d1: { n: r.d1_n, successes: r.d1_x },
    d7: { n: r.d7_n, successes: r.d7_x },
    sessions: { n: r.exposed, sum: r.sessions_sum, sumSquares: r.sessions_sq },
    playtime: { n: r.exposed, sum: r.playtime_sum, sumSquares: r.playtime_sq },
    revenue: { n: r.exposed, sum: r.robux_sum, sumSquares: r.robux_sq },
    payers: { n: r.exposed, successes: r.payers },
    errors: { n: r.exposed, successes: r.errors },
  }));
}
