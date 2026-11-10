import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type CreateFundingBudgetRequest,
  type CreateFundingSpendRequest,
  type FundingBudgetDto,
  type FundingOverviewDto,
  type FundingRevenueDto,
  type FundingSpendEntryDto,
  type UpdateFundingBudgetRequest,
  type UpdateFundingSpendRequest,
} from '@luaflow/contracts';
import {
  Prisma,
  withTenant,
  type DatabaseClient,
  type FundingBudget,
  type FundingSpendEntry,
  type TransactionClient,
} from '@luaflow/db';
import { gameWhere, type MembershipContext } from '@luaflow/orgs';
import type { Action, AuthorizationRequest } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import { fundingAlert, roundMoney, worstAlert } from './alerts.js';

const MAX_BUDGETS_PER_PROJECT = 50;
const MAX_SPEND_PER_BUDGET = 500;
const RECENT_REVENUE_DAYS = 28;
const BUDGET_NOT_FOUND = 'Funding budget not found.';
const SPEND_NOT_FOUND = 'Spend entry not found.';
const PROJECT_NOT_FOUND = 'Experience not found.';

const REVENUE_DISCLAIMER =
  'Gross Robux as Roblox reports via DailyRevenue. Not DevEx payout, not USD, and not converted.';

export interface FundingAuthorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

type SpendRow = FundingSpendEntry & {
  release: { id: string; name: string } | null;
  task: { id: string; number: number; title: string } | null;
};

type BudgetRow = FundingBudget & { project: { id: string; name: string } };

/**
 * Experience funding budgets for updates / LiveOps. Members enter allocation and spend by hand.
 * Revenue is read from stored Roblox DailyRevenue observations when available — never fabricated
 * and never converted to USD. This is not a payout, Stripe, or tax product.
 */
export class FundingService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: FundingAuthorizer,
    private readonly audit: AuditLogService,
  ) {}

  async overview(ctx: MembershipContext, projectId: string): Promise<FundingOverviewDto> {
    await this.authorizer.assertAllowed(ctx, 'funding.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null, ...gameWhere(ctx) },
        select: { id: true, name: true },
      });
      if (!project) throw new AppError('not_found', PROJECT_NOT_FOUND);

      const budgets = await tx.fundingBudget.findMany({
        where: { orgId, projectId: project.id },
        include: { project: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        take: MAX_BUDGETS_PER_PROJECT,
      });
      const spendRows = await tx.fundingSpendEntry.findMany({
        where: { orgId, projectId: project.id },
        include: {
          release: { select: { id: true, name: true } },
          task: { select: { id: true, number: true, title: true } },
        },
        orderBy: [{ spentOn: 'desc' }, { createdAt: 'desc' }],
        take: MAX_BUDGETS_PER_PROJECT * MAX_SPEND_PER_BUDGET,
      });

      const spendByBudget = new Map<string, number>();
      for (const row of spendRows) {
        spendByBudget.set(
          row.budgetId,
          roundMoney((spendByBudget.get(row.budgetId) ?? 0) + Number(row.amount)),
        );
      }

      const budgetDtos = budgets.map((row) => toBudgetDto(row, spendByBudget.get(row.id) ?? 0));
      const spend = spendRows.map(toSpendDto);
      const revenue = await loadRevenue(tx, orgId, project.id);

      const currencies = new Set(budgetDtos.map((b) => b.currency));
      const primaryCurrency = currencies.size === 1 ? [...currencies][0]! : null;
      const sameCurrency = primaryCurrency
        ? budgetDtos.filter((b) => b.currency === primaryCurrency)
        : [];
      const allocated = roundMoney(sameCurrency.reduce((sum, b) => sum + b.totalAllocated, 0));
      const totalSpend = roundMoney(sameCurrency.reduce((sum, b) => sum + b.totalSpend, 0));
      const alert =
        budgetDtos.length === 0
          ? { level: 'ok' as const, spendPct: null, message: 'No budgets yet.' }
          : worstAlert(budgetDtos.map((b) => b.alert));

      return {
        project,
        budgets: budgetDtos,
        spend,
        totals: {
          currency: primaryCurrency,
          allocated,
          spend: totalSpend,
          remaining: roundMoney(allocated - totalSpend),
          alert,
        },
        revenue,
      };
    });
  }

  /** Stored Roblox revenue only, for the core Game Overview; no budgets or spend. */
  async revenue(ctx: MembershipContext, projectId: string): Promise<FundingRevenueDto> {
    await this.authorizer.assertAllowed(ctx, 'funding.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null, ...gameWhere(ctx) },
        select: { id: true },
      });
      if (!project) throw new AppError('not_found', PROJECT_NOT_FOUND);
      return loadRevenue(tx, orgId, project.id);
    });
  }

  async createBudget(
    ctx: MembershipContext,
    projectId: string,
    input: CreateFundingBudgetRequest,
    request: RequestMeta,
  ): Promise<FundingBudgetDto> {
    await this.authorizer.assertAllowed(ctx, 'funding.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const project = await requireProject(tx, orgId, projectId, ctx);
      const count = await tx.fundingBudget.count({ where: { orgId, projectId: project.id } });
      if (count >= MAX_BUDGETS_PER_PROJECT) {
        throw new AppError(
          'plan_limit_reached',
          `An experience keeps at most ${MAX_BUDGETS_PER_PROJECT} funding budgets.`,
        );
      }
      const row = await tx.fundingBudget.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId: project.id,
          createdById: ctx.membership.userId,
          name: input.name,
          totalAllocated: money(input.totalAllocated),
          currency: input.currency ?? 'USD',
          periodStartsOn: date(input.periodStartsOn) ?? null,
          periodEndsOn: date(input.periodEndsOn) ?? null,
          notes: input.notes ?? null,
          alertThresholdPct: input.alertThresholdPct ?? 80,
        },
        include: { project: { select: { id: true, name: true } } },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'funding_budget.created',
          targetType: 'funding_budget',
          targetId: row.id,
          metadata: { projectId: project.id, totalAllocated: Number(row.totalAllocated) },
          request,
        },
        tx,
      );
      return toBudgetDto(row, 0);
    });
  }

  async updateBudget(
    ctx: MembershipContext,
    projectId: string,
    budgetId: string,
    input: UpdateFundingBudgetRequest,
    request: RequestMeta,
  ): Promise<FundingBudgetDto> {
    await this.authorizer.assertAllowed(ctx, 'funding.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await tx.fundingBudget.findFirst({
        where: { orgId, id: budgetId, ...gameWhere(ctx), projectId },
      });
      if (!existing) throw new AppError('not_found', BUDGET_NOT_FOUND);

      const periodStartsOn =
        input.periodStartsOn !== undefined ? date(input.periodStartsOn) : existing.periodStartsOn;
      const periodEndsOn =
        input.periodEndsOn !== undefined ? date(input.periodEndsOn) : existing.periodEndsOn;
      if (periodStartsOn && periodEndsOn && periodEndsOn < periodStartsOn) {
        throw new AppError('validation_failed', 'The end date is before the start date', [
          { path: 'periodEndsOn', message: 'The end date is before the start date' },
        ]);
      }

      const row = await tx.fundingBudget.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.totalAllocated !== undefined
            ? { totalAllocated: money(input.totalAllocated) }
            : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.periodStartsOn !== undefined
            ? { periodStartsOn: date(input.periodStartsOn) }
            : {}),
          ...(input.periodEndsOn !== undefined ? { periodEndsOn: date(input.periodEndsOn) } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.alertThresholdPct !== undefined
            ? { alertThresholdPct: input.alertThresholdPct }
            : {}),
        },
        include: { project: { select: { id: true, name: true } } },
      });
      const spend = await sumSpend(tx, orgId, row.id);
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'funding_budget.updated',
          targetType: 'funding_budget',
          targetId: row.id,
          metadata: { projectId: row.projectId },
          request,
        },
        tx,
      );
      return toBudgetDto(row, spend);
    });
  }

  async deleteBudget(
    ctx: MembershipContext,
    projectId: string,
    budgetId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'funding.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const existing = await tx.fundingBudget.findFirst({
        where: { orgId, id: budgetId, ...gameWhere(ctx), projectId },
      });
      if (!existing) throw new AppError('not_found', BUDGET_NOT_FOUND);
      await tx.fundingBudget.delete({ where: { id: existing.id } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'funding_budget.deleted',
          targetType: 'funding_budget',
          targetId: existing.id,
          metadata: { projectId },
          request,
        },
        tx,
      );
    });
  }

  async createSpend(
    ctx: MembershipContext,
    projectId: string,
    input: CreateFundingSpendRequest,
    request: RequestMeta,
  ): Promise<FundingSpendEntryDto> {
    await this.authorizer.assertAllowed(ctx, 'funding.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await requireProject(tx, orgId, projectId, ctx);
      const budget = await tx.fundingBudget.findFirst({
        where: { orgId, id: input.budgetId, ...gameWhere(ctx), projectId },
      });
      if (!budget) throw new AppError('not_found', BUDGET_NOT_FOUND);

      const count = await tx.fundingSpendEntry.count({ where: { orgId, budgetId: budget.id } });
      if (count >= MAX_SPEND_PER_BUDGET) {
        throw new AppError(
          'plan_limit_reached',
          `A budget keeps at most ${MAX_SPEND_PER_BUDGET} spend entries.`,
        );
      }

      const currency = input.currency ?? budget.currency;
      if (currency !== budget.currency) {
        throw new AppError('validation_failed', 'Spend must use the budget’s currency.', [
          { path: 'currency', message: `Use ${budget.currency}` },
        ]);
      }

      const release = await optionalRelease(tx, orgId, projectId, input.releaseId);
      const task = await optionalTask(tx, orgId, projectId, input.taskId);

      const row = await tx.fundingSpendEntry.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          budgetId: budget.id,
          createdById: ctx.membership.userId,
          amount: money(input.amount),
          currency,
          category: input.category,
          spentOn: date(input.spentOn)!,
          notes: input.notes ?? null,
          releaseId: release?.id ?? null,
          taskId: task?.id ?? null,
        },
        include: {
          release: { select: { id: true, name: true } },
          task: { select: { id: true, number: true, title: true } },
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'funding_spend.created',
          targetType: 'funding_spend',
          targetId: row.id,
          metadata: {
            projectId,
            budgetId: budget.id,
            amount: Number(row.amount),
            category: row.category,
          },
          request,
        },
        tx,
      );
      return toSpendDto(row);
    });
  }

  async updateSpend(
    ctx: MembershipContext,
    projectId: string,
    entryId: string,
    input: UpdateFundingSpendRequest,
    request: RequestMeta,
  ): Promise<FundingSpendEntryDto> {
    await this.authorizer.assertAllowed(ctx, 'funding.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await tx.fundingSpendEntry.findFirst({
        where: { orgId, id: entryId, ...gameWhere(ctx), projectId },
      });
      if (!existing) throw new AppError('not_found', SPEND_NOT_FOUND);

      const budget = await tx.fundingBudget.findFirst({
        where: { orgId, id: existing.budgetId },
      });
      if (!budget) throw new AppError('not_found', BUDGET_NOT_FOUND);

      const currency = input.currency ?? existing.currency;
      if (currency !== budget.currency) {
        throw new AppError('validation_failed', 'Spend must use the budget’s currency.', [
          { path: 'currency', message: `Use ${budget.currency}` },
        ]);
      }

      const release =
        input.releaseId !== undefined
          ? await optionalRelease(tx, orgId, projectId, input.releaseId)
          : undefined;
      const task =
        input.taskId !== undefined
          ? await optionalTask(tx, orgId, projectId, input.taskId)
          : undefined;

      const row = await tx.fundingSpendEntry.update({
        where: { id: existing.id },
        data: {
          ...(input.amount !== undefined ? { amount: money(input.amount) } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(input.spentOn !== undefined ? { spentOn: date(input.spentOn)! } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.releaseId !== undefined ? { releaseId: release?.id ?? null } : {}),
          ...(input.taskId !== undefined ? { taskId: task?.id ?? null } : {}),
        },
        include: {
          release: { select: { id: true, name: true } },
          task: { select: { id: true, number: true, title: true } },
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'funding_spend.updated',
          targetType: 'funding_spend',
          targetId: row.id,
          metadata: { projectId, budgetId: row.budgetId },
          request,
        },
        tx,
      );
      return toSpendDto(row);
    });
  }

  async deleteSpend(
    ctx: MembershipContext,
    projectId: string,
    entryId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'funding.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const existing = await tx.fundingSpendEntry.findFirst({
        where: { orgId, id: entryId, ...gameWhere(ctx), projectId },
      });
      if (!existing) throw new AppError('not_found', SPEND_NOT_FOUND);
      await tx.fundingSpendEntry.delete({ where: { id: existing.id } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'funding_spend.deleted',
          targetType: 'funding_spend',
          targetId: existing.id,
          metadata: { projectId, budgetId: existing.budgetId },
          request,
        },
        tx,
      );
    });
  }
}

async function requireProject(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  ctx: MembershipContext,
) {
  const project = await tx.project.findFirst({
    where: { orgId, id: projectId, deletedAt: null, ...gameWhere(ctx) },
    select: { id: true, name: true },
  });
  if (!project) throw new AppError('not_found', PROJECT_NOT_FOUND);
  return project;
}

async function optionalRelease(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  releaseId: string | null | undefined,
) {
  if (releaseId === undefined || releaseId === null) return null;
  const release = await tx.release.findFirst({
    where: { orgId, id: releaseId, OR: [{ projectId }, { projectId: null }] },
    select: { id: true, name: true },
  });
  if (!release) {
    throw new AppError('validation_failed', 'That update was not found in this studio.', [
      { path: 'releaseId', message: 'Unknown update' },
    ]);
  }
  return release;
}

async function optionalTask(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  taskId: string | null | undefined,
) {
  if (taskId === undefined || taskId === null) return null;
  const task = await tx.task.findFirst({
    where: { orgId, id: taskId, OR: [{ projectId }, { projectId: null }] },
    select: { id: true, number: true, title: true },
  });
  if (!task) {
    throw new AppError('validation_failed', 'That task was not found in this studio.', [
      { path: 'taskId', message: 'Unknown task' },
    ]);
  }
  return task;
}

async function sumSpend(tx: TransactionClient, orgId: string, budgetId: string): Promise<number> {
  const agg = await tx.fundingSpendEntry.aggregate({
    where: { orgId, budgetId },
    _sum: { amount: true },
  });
  return agg._sum.amount === null ? 0 : Number(agg._sum.amount);
}

async function loadRevenue(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
): Promise<FundingRevenueDto> {
  const base = {
    source: 'roblox_analytics_daily_revenue' as const,
    label: 'Roblox Analytics Query API · DailyRevenue',
    unit: 'robux' as const,
    disclaimer: REVENUE_DISCLAIMER,
    recentDays: RECENT_REVENUE_DAYS,
  };

  const rows = await tx.metricObservation.findMany({
    where: {
      orgId,
      projectId,
      metric: 'DailyRevenue',
      breakdown: '',
    },
    select: { value: true, bucketTime: true, isMock: true },
    orderBy: { bucketTime: 'desc' },
    take: 400,
  });

  if (rows.length === 0) {
    return {
      ...base,
      lifetimeRobux: null,
      recentRobux: null,
      dayCount: 0,
      isMock: false,
      available: false,
    };
  }

  const cutoff = new Date(rows[0]!.bucketTime);
  cutoff.setUTCDate(cutoff.getUTCDate() - (RECENT_REVENUE_DAYS - 1));
  cutoff.setUTCHours(0, 0, 0, 0);

  let lifetime = 0;
  let recent = 0;
  let isMock = false;
  for (const row of rows) {
    lifetime += row.value;
    if (row.bucketTime >= cutoff) recent += row.value;
    if (row.isMock) isMock = true;
  }

  return {
    ...base,
    lifetimeRobux: Math.round(lifetime * 100) / 100,
    recentRobux: Math.round(recent * 100) / 100,
    dayCount: rows.length,
    isMock,
    available: true,
  };
}

const date = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(`${value}T00:00:00Z`);
const money = (value: number) => new Prisma.Decimal(value.toFixed(2));

function toBudgetDto(row: BudgetRow, totalSpend: number): FundingBudgetDto {
  const totalAllocated = Number(row.totalAllocated);
  const spend = roundMoney(totalSpend);
  const { remaining, alert } = fundingAlert(totalAllocated, spend, row.alertThresholdPct);
  return {
    id: row.id,
    project: row.project,
    name: row.name,
    totalAllocated,
    currency: row.currency,
    periodStartsOn: row.periodStartsOn?.toISOString().slice(0, 10) ?? null,
    periodEndsOn: row.periodEndsOn?.toISOString().slice(0, 10) ?? null,
    notes: row.notes,
    alertThresholdPct: row.alertThresholdPct,
    totalSpend: spend,
    remaining,
    alert,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toSpendDto(row: SpendRow): FundingSpendEntryDto {
  return {
    id: row.id,
    budgetId: row.budgetId,
    amount: Number(row.amount),
    currency: row.currency,
    category: row.category,
    spentOn: row.spentOn.toISOString().slice(0, 10),
    notes: row.notes,
    release: row.release,
    task: row.task,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
