import {
  AppError,
  FunnelDefinitionSchema,
  type FunnelDefinition,
  type FunnelStatusDto,
  type SaveAnalysisRequest,
  type SavedAnalysisDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import type { PlanFeatureGate } from '../plan-gate.js';
import { MAX_FUNNEL_STATUSES, funnelStatus } from './funnel-status.js';
import { assertProject, type AnalyticsAuthorizer } from './types.js';

const NOT_FOUND = 'That saved analysis was not found.';
const LIST_LIMIT = 200;

type Row = Awaited<ReturnType<TransactionClient['savedAnalysis']['findFirstOrThrow']>>;

/** PRIVATE items are visible to their creator only; STUDIO items to every member who can read analytics. */
export function visibleTo(userId: string) {
  return { OR: [{ visibility: 'STUDIO' as const }, { createdById: userId }] };
}

/**
 * Saved Explore queries and funnels of one experience. Reading needs analytics.read; saving,
 * changing and removing need analytics.save. Someone else's PRIVATE item looks like it does not
 * exist.
 */
export class SavedAnalysesService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: AnalyticsAuthorizer,
    /** The plan's funnel limit; saved analyses of other kinds are not counted. */
    private readonly gate: PlanFeatureGate,
  ) {}

  async list(ctx: MembershipContext, projectId: string): Promise<SavedAnalysisDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      const rows = await tx.savedAnalysis.findMany({
        where: { orgId, projectId, archivedAt: null, ...visibleTo(ctx.membership.userId) },
        orderBy: { updatedAt: 'desc' },
        take: LIST_LIMIT,
      });
      return this.describe(tx, rows);
    });
  }

  /** Created / receiving / active for the funnels the member can see (newest first, capped). */
  async funnelStatuses(
    ctx: MembershipContext,
    projectId: string,
    now: Date = new Date(),
  ): Promise<FunnelStatusDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      const rows = await tx.savedAnalysis.findMany({
        where: {
          orgId,
          projectId,
          kind: 'FUNNEL',
          archivedAt: null,
          ...visibleTo(ctx.membership.userId),
        },
        orderBy: { updatedAt: 'desc' },
        select: { id: true, definition: true },
        take: MAX_FUNNEL_STATUSES,
      });
      const out: FunnelStatusDto[] = [];
      for (const row of rows) {
        const definition = FunnelDefinitionSchema.safeParse(row.definition);
        if (!definition.success) continue;
        out.push(await funnelStatus(tx, orgId, projectId, row.id, definition.data, now));
      }
      return out;
    });
  }

  async create(
    ctx: MembershipContext,
    projectId: string,
    input: SaveAnalysisRequest,
  ): Promise<SavedAnalysisDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      if (input.kind === 'FUNNEL') {
        await this.gate.assertCanAdd(tx, {
          orgId,
          feature: 'funnels',
          count: (per) =>
            tx.savedAnalysis.count({
              where: { orgId, kind: 'FUNNEL', ...(per === 'game' ? { projectId } : {}) },
            }),
        });
      }
      const row = await tx.savedAnalysis.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          kind: input.kind,
          name: input.name,
          definition: input.definition,
          visibility: input.visibility,
          createdById: ctx.membership.userId,
        },
      });
      const [dto] = await this.describe(tx, [row]);
      return dto as SavedAnalysisDto;
    });
  }

  async update(
    ctx: MembershipContext,
    projectId: string,
    analysisId: string,
    input: SaveAnalysisRequest,
  ): Promise<SavedAnalysisDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, ctx, projectId, analysisId);
      const row = await tx.savedAnalysis.update({
        where: { id: existing.id },
        data: {
          kind: input.kind,
          name: input.name,
          definition: input.definition,
          visibility: input.visibility,
        },
      });
      const [dto] = await this.describe(tx, [row]);
      return dto as SavedAnalysisDto;
    });
  }

  /**
   * The studio-wide funnel with this name: updated when it exists, else created. Funnel setup
   * (Studio plugin, CLI, a member's AI tool) saves through this, so repeating setup never
   * leaves two copies.
   */
  async upsertStudioFunnel(
    ctx: MembershipContext,
    projectId: string,
    name: string,
    definition: FunnelDefinition,
  ): Promise<{ analysis: SavedAnalysisDto; created: boolean }> {
    const input = { kind: 'FUNNEL' as const, name, definition, visibility: 'STUDIO' as const };
    const existing = (await this.list(ctx, projectId)).find(
      (item) => item.kind === 'FUNNEL' && item.visibility === 'STUDIO' && item.name === name,
    );
    return existing
      ? { analysis: await this.update(ctx, projectId, existing.id, input), created: false }
      : { analysis: await this.create(ctx, projectId, input), created: true };
  }

  async remove(ctx: MembershipContext, projectId: string, analysisId: string): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, ctx, projectId, analysisId);
      await tx.savedAnalysis.update({
        where: { id: existing.id },
        data: { archivedAt: new Date() },
      });
    });
  }

  private async find(
    tx: TransactionClient,
    ctx: MembershipContext,
    projectId: string,
    analysisId: string,
  ): Promise<Row> {
    const row = await tx.savedAnalysis.findFirst({
      where: {
        orgId: ctx.org.id,
        projectId,
        id: analysisId,
        archivedAt: null,
        ...visibleTo(ctx.membership.userId),
      },
    });
    if (!row) throw new AppError('not_found', NOT_FOUND);
    return row;
  }

  private async describe(tx: TransactionClient, rows: Row[]): Promise<SavedAnalysisDto[]> {
    const userIds = [...new Set(rows.map((row) => row.createdById))];
    const users =
      userIds.length === 0
        ? []
        : await tx.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, displayName: true },
          });
    const names = new Map(users.map((u) => [u.id, u.displayName]));
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      name: row.name,
      definition: row.definition,
      visibility: row.visibility,
      createdById: row.createdById,
      createdByName: names.get(row.createdById) ?? null,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }
}
