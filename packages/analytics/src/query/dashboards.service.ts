import {
  AppError,
  DashboardWidgetSchema,
  type DashboardDto,
  type SaveDashboardRequest,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { isPredefinedDashboard, predefinedDashboards } from './predefined-dashboards.js';
import { visibleTo } from './saved.service.js';
import { assertProject, type AnalyticsAuthorizer } from './types.js';

const NOT_FOUND = 'That dashboard was not found.';
const READ_ONLY = 'Built-in dashboards cannot be changed. Save a copy instead.';
const LIST_LIMIT = 100;
const Widgets = DashboardWidgetSchema.array();

type Row = Awaited<ReturnType<TransactionClient['dashboard']['findFirstOrThrow']>>;

function toDto(row: Row): DashboardDto {
  const widgets = Widgets.safeParse(row.widgets);
  return {
    id: row.id,
    name: row.name,
    widgets: widgets.success ? widgets.data : [],
    visibility: row.visibility,
    createdById: row.createdById,
    updatedAt: row.updatedAt.toISOString(),
    predefined: false,
  };
}

/**
 * Custom dashboards of one experience plus the built-in ones (Overview, Engagement,
 * Monetization, Health). Reading needs analytics.read; writing needs analytics.save; built-in
 * dashboards are read-only and someone else's PRIVATE dashboard looks like it does not exist.
 */
export class DashboardsService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: AnalyticsAuthorizer,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async list(ctx: MembershipContext, projectId: string): Promise<DashboardDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const custom = await withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      return tx.dashboard.findMany({
        where: { orgId, projectId, archivedAt: null, ...visibleTo(ctx.membership.userId) },
        orderBy: { updatedAt: 'desc' },
        take: LIST_LIMIT,
      });
    });
    return [...predefinedDashboards(this.clock()), ...custom.map(toDto)];
  }

  async get(ctx: MembershipContext, projectId: string, dashboardId: string): Promise<DashboardDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      const predefined = predefinedDashboards(this.clock()).find((d) => d.id === dashboardId);
      if (predefined) return predefined;
      return toDto(await this.find(tx, ctx, projectId, dashboardId));
    });
  }

  async create(
    ctx: MembershipContext,
    projectId: string,
    input: SaveDashboardRequest,
  ): Promise<DashboardDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      const row = await tx.dashboard.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          name: input.name,
          widgets: input.widgets,
          visibility: input.visibility,
          createdById: ctx.membership.userId,
        },
      });
      return toDto(row);
    });
  }

  async update(
    ctx: MembershipContext,
    projectId: string,
    dashboardId: string,
    input: SaveDashboardRequest,
  ): Promise<DashboardDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    if (isPredefinedDashboard(dashboardId)) throw new AppError('conflict', READ_ONLY);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, ctx, projectId, dashboardId);
      const row = await tx.dashboard.update({
        where: { id: existing.id },
        data: { name: input.name, widgets: input.widgets, visibility: input.visibility },
      });
      return toDto(row);
    });
  }

  async remove(ctx: MembershipContext, projectId: string, dashboardId: string): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    if (isPredefinedDashboard(dashboardId)) throw new AppError('conflict', READ_ONLY);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, ctx, projectId, dashboardId);
      await tx.dashboard.update({ where: { id: existing.id }, data: { archivedAt: new Date() } });
    });
  }

  private async find(
    tx: TransactionClient,
    ctx: MembershipContext,
    projectId: string,
    dashboardId: string,
  ): Promise<Row> {
    await assertProject(tx, ctx.org.id, projectId);
    const row = await tx.dashboard.findFirst({
      where: {
        orgId: ctx.org.id,
        projectId,
        id: dashboardId,
        archivedAt: null,
        ...visibleTo(ctx.membership.userId),
      },
    });
    if (!row) throw new AppError('not_found', NOT_FOUND);
    return row;
  }
}
