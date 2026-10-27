import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import { AppError, type CampaignPlanDto, type SaveCampaignPlanRequest } from '@luaflow/contracts';
import { Prisma, withTenant, type CampaignPlan, type DatabaseClient } from '@luaflow/db';
import { gameWhere, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import type { HealthAuthorizer } from './health.service.js';

const MAX_PLANS_PER_PROJECT = 100;
const NOT_FOUND = 'Campaign plan not found.';

/**
 * Advertising campaigns the studio plans and tracks by hand. ShipLua stores what members enter
 * and works out cost per play only from those numbers. It never connects to an ad account and
 * never starts, pauses or changes a campaign.
 */
export class CampaignsService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: HealthAuthorizer,
    private readonly audit: AuditLogService,
  ) {}

  async list(ctx: MembershipContext, projectId?: string): Promise<CampaignPlanDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.campaignPlan.findMany({
        where: {
          orgId,
          ...gameWhere(ctx),
          ...(projectId ? { projectId } : {}),
          project: { deletedAt: null },
        },
        include: { project: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      return rows.map(toDto);
    });
  }

  async create(
    ctx: MembershipContext,
    input: SaveCampaignPlanRequest,
    request: RequestMeta,
  ): Promise<CampaignPlanDto> {
    await this.authorizer.assertAllowed(ctx, 'campaign.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: input.projectId, deletedAt: null },
      });
      if (!project) {
        throw new AppError('validation_failed', 'Pick one of this studio’s experiences.', [
          { path: 'projectId', message: 'Unknown experience' },
        ]);
      }
      const count = await tx.campaignPlan.count({ where: { orgId, projectId: project.id } });
      if (count >= MAX_PLANS_PER_PROJECT) {
        throw new AppError(
          'plan_limit_reached',
          `An experience keeps at most ${MAX_PLANS_PER_PROJECT} campaign plans.`,
        );
      }
      const row = await tx.campaignPlan.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId: project.id,
          createdById: ctx.membership.userId,
          ...fields(input),
          name: input.name,
        },
        include: { project: { select: { id: true, name: true } } },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'campaign_plan.saved',
          targetType: 'campaign_plan',
          targetId: row.id,
          metadata: { projectId: project.id },
          request,
        },
        tx,
      );
      return toDto(row);
    });
  }

  async update(
    ctx: MembershipContext,
    id: string,
    input: SaveCampaignPlanRequest,
    request: RequestMeta,
  ): Promise<CampaignPlanDto> {
    await this.authorizer.assertAllowed(ctx, 'campaign.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await tx.campaignPlan.findFirst({ where: { orgId, id, ...gameWhere(ctx) } });
      if (!existing) throw new AppError('not_found', NOT_FOUND);
      if (existing.projectId !== input.projectId) {
        throw new AppError('validation_failed', 'A campaign plan stays with its experience.', [
          { path: 'projectId', message: 'Cannot move a plan' },
        ]);
      }
      const row = await tx.campaignPlan.update({
        where: { id: existing.id },
        data: { ...fields(input), name: input.name },
        include: { project: { select: { id: true, name: true } } },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'campaign_plan.saved',
          targetType: 'campaign_plan',
          targetId: row.id,
          metadata: { projectId: row.projectId },
          request,
        },
        tx,
      );
      return toDto(row);
    });
  }

  async remove(ctx: MembershipContext, id: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'campaign.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const existing = await tx.campaignPlan.findFirst({ where: { orgId, id, ...gameWhere(ctx) } });
      if (!existing) throw new AppError('not_found', NOT_FOUND);
      await tx.campaignPlan.delete({ where: { id: existing.id } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'campaign_plan.deleted',
          targetType: 'campaign_plan',
          targetId: existing.id,
          request,
        },
        tx,
      );
    });
  }
}

const date = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(`${value}T00:00:00Z`);
const money = (value: number | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Prisma.Decimal(value.toFixed(2));

function fields(input: SaveCampaignPlanRequest) {
  return {
    goal: input.goal ?? null,
    channel: input.channel ?? null,
    ...(input.status ? { status: input.status } : {}),
    budget: money(input.budget) ?? null,
    ...(input.currency ? { currency: input.currency } : {}),
    startsOn: date(input.startsOn) ?? null,
    endsOn: date(input.endsOn) ?? null,
    spend: money(input.spend) ?? null,
    impressions: input.impressions ?? null,
    clicks: input.clicks ?? null,
    plays: input.plays ?? null,
    notes: input.notes ?? null,
  };
}

function toDto(row: CampaignPlan & { project: { id: string; name: string } }): CampaignPlanDto {
  const spend = row.spend === null ? null : Number(row.spend);
  return {
    id: row.id,
    project: row.project,
    name: row.name,
    goal: row.goal,
    channel: row.channel,
    status: row.status,
    budget: row.budget === null ? null : Number(row.budget),
    currency: row.currency,
    startsOn: row.startsOn?.toISOString().slice(0, 10) ?? null,
    endsOn: row.endsOn?.toISOString().slice(0, 10) ?? null,
    spend,
    impressions: row.impressions,
    clicks: row.clicks,
    plays: row.plays,
    notes: row.notes,
    derived: {
      costPerPlay:
        spend !== null && row.plays !== null && row.plays > 0
          ? Math.round((spend / row.plays) * 10_000) / 10_000
          : null,
      clickThroughRate:
        row.clicks !== null && row.impressions !== null && row.impressions > 0
          ? row.clicks / row.impressions
          : null,
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
