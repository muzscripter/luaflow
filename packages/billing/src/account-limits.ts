import type { BillingPlan, DatabaseClient } from '@luaflow/db';
import { withTenant } from '@luaflow/db';
import { AppError } from '@luaflow/contracts';
import { planById, type PlanLimits } from './catalog.js';

/** Server overrides of the per-plan game and studio limits (PLAN_LIMITS_OVERRIDE). */
export type AccountLimitOverrides = Partial<
  Record<BillingPlan, { games?: number | null; studios?: number | null }>
>;

export interface Allowance {
  plan: BillingPlan;
  planName: string;
  /** null means no limit. */
  limit: number | null;
  used: number;
  canAdd: boolean;
}

/** The plan and limits of one account (the highest plan across its studios). */
export interface AccountPlans {
  limitsForUser(userId: string): Promise<{ plan: BillingPlan; limits: PlanLimits }>;
}

const MAX_OWNED = 50;

/**
 * Game and studio limits per account and plan: games count across every studio the account owns,
 * and a studio's games belong to its first owner's account. Read here, enforced where games and
 * studios are created (ProjectsService.create, OrgsService.createOrg), so the website, the API,
 * shipLua MCP, the CLI and the Studio plugin all meet the same limit.
 */
export class AccountLimits {
  constructor(
    private readonly db: DatabaseClient,
    private readonly plans: AccountPlans,
    private readonly overrides: AccountLimitOverrides = {},
  ) {}

  private async limitsOf(userId: string) {
    const { plan, limits } = await this.plans.limitsForUser(userId);
    const override = this.overrides[plan] ?? {};
    return {
      plan,
      planName: planById(plan).name,
      games: override.games !== undefined ? override.games : limits.maxGames,
      studios: override.studios !== undefined ? override.studios : limits.maxStudios,
    };
  }

  private async ownedOrgIds(userId: string): Promise<string[]> {
    const rows = await this.db.membership.findMany({
      where: { userId, role: 'OWNER', org: { deletedAt: null } },
      select: { orgId: true },
      take: MAX_OWNED,
    });
    return rows.map((row) => row.orgId);
  }

  /** Room for another game in this studio, on its owner's account. */
  async games(orgId: string): Promise<Allowance> {
    const owner = await this.db.membership.findFirst({
      where: { orgId, role: 'OWNER' },
      orderBy: { createdAt: 'asc' },
      select: { userId: true },
    });
    if (!owner) throw new AppError('not_found', 'Studio not found.');
    const limits = await this.limitsOf(owner.userId);
    let used = 0;
    for (const id of await this.ownedOrgIds(owner.userId)) {
      used += await withTenant(this.db, id, (tx) =>
        tx.project.count({ where: { orgId: id, deletedAt: null } }),
      );
    }
    return {
      plan: limits.plan,
      planName: limits.planName,
      limit: limits.games,
      used,
      canAdd: limits.games === null || used < limits.games,
    };
  }

  /** Room for another studio owned by this account. */
  async studios(userId: string): Promise<Allowance> {
    const limits = await this.limitsOf(userId);
    const used = await this.db.membership.count({
      where: { userId, role: 'OWNER', org: { deletedAt: null } },
    });
    return {
      plan: limits.plan,
      planName: limits.planName,
      limit: limits.studios,
      used,
      canAdd: limits.studios === null || used < limits.studios,
    };
  }
}
