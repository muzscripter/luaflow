import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { OrgsService, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { FundingService } from './funding.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}

const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
const orgs = new OrgsService(db, audit, { send: () => Promise.resolve() });
const funding = new FundingService(db, orgs, audit);
const request = { ipAddress: '198.51.100.3', userAgent: 'vitest', requestId: 'funding' };

afterAll(async () => {
  await db.$disconnect();
});

async function workspace(): Promise<{
  ctx: MembershipContext;
  projectId: string;
  userId: string;
}> {
  const user = await db.user.create({
    data: { id: uuidv7(), email: `f-${randomUUID()}@example.com`, displayName: 'Owner' },
  });
  const created = await orgs.createOrg(
    user,
    { name: 'Funding', slug: `f-${randomUUID().slice(0, 12)}` },
    request,
  );
  const ctx = await orgs.getMembershipContext(created.org.id, user.id);
  const projectId = uuidv7();
  await withTenant(db, ctx.org.id, async (tx) => {
    await tx.project.create({
      data: {
        id: projectId,
        orgId: ctx.org.id,
        name: 'Funded Tycoon',
        createdById: user.id,
      },
    });
  });
  return { ctx, projectId, userId: user.id };
}

describe('FundingService', () => {
  it('tracks budget remaining, warns at the threshold, and reads DailyRevenue', async () => {
    const { ctx, projectId } = await workspace();
    const empty = await funding.overview(ctx, projectId);
    expect(empty.budgets).toEqual([]);
    expect(empty.revenue.available).toBe(false);
    expect(empty.revenue.source).toBe('roblox_analytics_daily_revenue');

    const budget = await funding.createBudget(
      ctx,
      projectId,
      {
        name: 'Halloween',
        totalAllocated: 100,
        currency: 'USD',
        alertThresholdPct: 80,
      },
      request,
    );
    expect(budget.remaining).toBe(100);
    expect(budget.alert.level).toBe('ok');

    await funding.createSpend(
      ctx,
      projectId,
      {
        budgetId: budget.id,
        amount: 80,
        category: 'UPDATE',
        spentOn: '2026-10-15',
      },
      request,
    );

    await withTenant(db, ctx.org.id, async (tx) => {
      const day = (offset: number) => {
        const d = new Date('2026-10-20T00:00:00Z');
        d.setUTCDate(d.getUTCDate() - offset);
        return d;
      };
      for (let i = 0; i < 3; i++) {
        await tx.metricObservation.create({
          data: {
            id: uuidv7(),
            orgId: ctx.org.id,
            projectId,
            metric: 'DailyRevenue',
            granularity: 'Day',
            breakdown: '',
            bucketTime: day(i),
            value: 50 + i * 10,
            status: 'Valid',
            isMock: true,
            fetchedAt: new Date(),
          },
        });
      }
    });

    const overview = await funding.overview(ctx, projectId);
    expect(overview.budgets).toHaveLength(1);
    expect(overview.budgets[0]?.totalSpend).toBe(80);
    expect(overview.budgets[0]?.remaining).toBe(20);
    expect(overview.budgets[0]?.alert.level).toBe('warning');
    expect(overview.revenue.available).toBe(true);
    expect(overview.revenue.isMock).toBe(true);
    expect(overview.revenue.lifetimeRobux).toBe(180);
    expect(overview.revenue.dayCount).toBe(3);

    await funding.createSpend(
      ctx,
      projectId,
      {
        budgetId: budget.id,
        amount: 30,
        category: 'ADS',
        spentOn: '2026-10-16',
      },
      request,
    );
    const over = await funding.overview(ctx, projectId);
    expect(over.budgets[0]?.alert.level).toBe('over');
    expect(over.budgets[0]?.remaining).toBe(-10);

    await funding.deleteBudget(ctx, projectId, budget.id, request);
    expect((await funding.overview(ctx, projectId)).budgets).toEqual([]);
  });

  it('returns not_found for an unknown experience', async () => {
    const { ctx } = await workspace();
    await expect(funding.overview(ctx, uuidv7())).rejects.toMatchObject({
      code: 'not_found',
    } satisfies Partial<AppError>);
  });
});
