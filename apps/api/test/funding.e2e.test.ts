import { withTenant } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  lastMailToken,
  signup,
  startTestApp,
  type Client,
  type TestApp,
} from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function invite(owner: Client, orgId: string, role: string) {
  const member = await signup(t);
  await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, { email: member.email, role });
  const token = lastMailToken(t, 'invitation');
  const accepted = await call(t, member, 'POST', '/v1/invitations/accept', { token });
  expect(accepted.statusCode, accepted.body).toBe(200);
  return member;
}

describe('game funding budgets API', () => {
  it('tracks budgets and spend, compares revenue when present, and isolates tenants', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Funded Obby',
    });
    const projectId = project.json<{ project: { id: string } }>().project.id;
    const base = `/v1/orgs/${orgId}/projects/${projectId}/funding`;

    const empty = await call(t, owner, 'GET', base);
    expect(empty.statusCode, empty.body).toBe(200);
    const emptyBody = empty.json<{
      budgets: unknown[];
      revenue: { available: boolean; source: string; unit: string };
      totals: { allocated: number; spend: number };
    }>();
    expect(emptyBody.budgets).toEqual([]);
    expect(emptyBody.revenue.available).toBe(false);
    expect(emptyBody.revenue.source).toBe('roblox_analytics_daily_revenue');
    expect(emptyBody.revenue.unit).toBe('robux');
    expect(emptyBody.totals.allocated).toBe(0);

    const created = await call(t, owner, 'POST', `${base}/budgets`, {
      name: 'Halloween LiveOps',
      totalAllocated: 1000,
      currency: 'USD',
      alertThresholdPct: 80,
      periodStartsOn: '2026-10-01',
      periodEndsOn: '2026-10-31',
    });
    expect(created.statusCode, created.body).toBe(201);
    const budget = created.json<{
      budget: { id: string; remaining: number; alert: { level: string } };
    }>().budget;
    expect(budget.remaining).toBe(1000);
    expect(budget.alert.level).toBe('ok');

    const spend = await call(t, owner, 'POST', `${base}/spend`, {
      budgetId: budget.id,
      amount: 850,
      category: 'UPDATE',
      spentOn: '2026-10-15',
      notes: 'Contractor polish',
    });
    expect(spend.statusCode, spend.body).toBe(201);

    await withTenant(t.db, orgId, async (tx) => {
      const day = (offset: number) => {
        const d = new Date('2026-10-20T00:00:00Z');
        d.setUTCDate(d.getUTCDate() - offset);
        return d;
      };
      for (let i = 0; i < 5; i++) {
        await tx.metricObservation.create({
          data: {
            id: uuidv7(),
            orgId,
            projectId,
            metric: 'DailyRevenue',
            granularity: 'Day',
            breakdown: '',
            bucketTime: day(i),
            value: 100 + i * 10,
            status: 'Valid',
            isMock: true,
            fetchedAt: new Date(),
          },
        });
      }
    });

    const overview = await call(t, owner, 'GET', base);
    expect(overview.statusCode, overview.body).toBe(200);
    const body = overview.json<{
      budgets: { alert: { level: string }; totalSpend: number; remaining: number }[];
      totals: { spend: number; remaining: number; alert: { level: string } };
      revenue: {
        available: boolean;
        isMock: boolean;
        lifetimeRobux: number;
        recentRobux: number;
        dayCount: number;
      };
    }>();
    expect(body.budgets[0]?.totalSpend).toBe(850);
    expect(body.budgets[0]?.remaining).toBe(150);
    expect(body.budgets[0]?.alert.level).toBe('warning');
    expect(body.totals.spend).toBe(850);
    expect(body.totals.alert.level).toBe('warning');
    expect(body.revenue.available).toBe(true);
    expect(body.revenue.isMock).toBe(true);
    expect(body.revenue.dayCount).toBe(5);
    expect(body.revenue.lifetimeRobux).toBe(600);
    expect(body.revenue.recentRobux).toBe(600);

    const overSpend = await call(t, owner, 'POST', `${base}/spend`, {
      budgetId: budget.id,
      amount: 200,
      category: 'ADS',
      spentOn: '2026-10-16',
    });
    expect(overSpend.statusCode, overSpend.body).toBe(201);
    const over = (await call(t, owner, 'GET', base)).json<{
      budgets: { alert: { level: string }; remaining: number }[];
    }>();
    expect(over.budgets[0]?.alert.level).toBe('over');
    expect(over.budgets[0]?.remaining).toBe(-50);

    const viewer = await invite(owner, orgId, 'VIEWER');
    expect((await call(t, viewer, 'GET', base)).statusCode).toBe(200);
    expect(
      (await call(t, viewer, 'POST', `${base}/budgets`, { name: 'Nope', totalAllocated: 1 }))
        .statusCode,
    ).toBe(403);

    const stranger = await signup(t);
    expect((await call(t, stranger, 'GET', base)).statusCode).toBe(404);
    expect(
      (
        await call(t, stranger, 'POST', `${base}/budgets`, {
          name: 'Steal',
          totalAllocated: 10,
        })
      ).statusCode,
    ).toBe(404);

    const removed = await call(t, owner, 'DELETE', `${base}/budgets/${budget.id}`);
    expect(removed.statusCode).toBe(204);
    const after = (await call(t, owner, 'GET', base)).json<{ budgets: unknown[] }>();
    expect(after.budgets).toEqual([]);
  });
});
