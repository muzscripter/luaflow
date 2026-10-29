import { withTenant } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({
    PLAN_LIMITS_OVERRIDE: JSON.stringify({ FREE: { games: 3, studios: 3 } }),
  });
});
afterAll(async () => {
  await t.close();
});

describe('plan policy API', () => {
  it('reports game slots and enforces the last studio slot under concurrent requests', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const allowance = await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/allowance`);
    expect(allowance.json()).toMatchObject({ used: 0, limit: 3, canAdd: true });
    for (let i = 0; i < 3; i++) {
      const added = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
        name: `Game ${i}`,
      });
      expect(added.statusCode, added.body).toBe(201);
    }
    expect(
      (await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/allowance`)).json(),
    ).toMatchObject({ used: 3, limit: 3, canAdd: false });
    expect(
      (await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Fourth' })).statusCode,
    ).toBe(402);
    await createOrg(t, owner);
    const requests = await Promise.all([
      call(t, owner, 'POST', '/v1/orgs', { name: 'Third', slug: `third-${orgId.slice(0, 8)}` }),
      call(t, owner, 'POST', '/v1/orgs', { name: 'Fourth', slug: `fourth-${orgId.slice(0, 8)}` }),
    ]);
    expect(requests.map((response) => response.statusCode).sort()).toEqual([201, 402]);
  });

  it('reports backend-configured studio counts and rejects the next creation at the cap', async () => {
    const owner = await signup(t);
    const before = await call(t, owner, 'GET', '/v1/orgs/allowance');
    expect(before.json()).toMatchObject({ used: 0, limit: 3, canAdd: true });
    for (let i = 0; i < 3; i++) await createOrg(t, owner);
    const atLimit = await call(t, owner, 'GET', '/v1/orgs/allowance');
    expect(atLimit.json()).toMatchObject({ used: 3, limit: 3, canAdd: false });
    const refused = await call(t, owner, 'POST', '/v1/orgs', {
      name: 'Over quota',
      slug: 'over-quota-plan-test',
    });
    expect(refused.statusCode).toBe(402);
    expect(refused.json()).toMatchObject({ error: { code: 'plan_limit_reached' } });
  });

  it('counts every owned studio when configured limits exceed the old 50-studio lookup', async () => {
    const owner = await signup(t);
    const ids = Array.from({ length: 51 }, () => uuidv7());
    await t.db.organization.createMany({
      data: ids.map((id) => ({ id, name: 'Existing studio', slug: `existing-${id}` })),
    });
    await t.db.membership.createMany({
      data: ids.map((orgId) => ({
        id: uuidv7(),
        orgId,
        userId: owner.userId,
        role: 'OWNER' as const,
      })),
    });
    for (const orgId of ids) {
      await withTenant(t.db, orgId, (tx) =>
        tx.project.create({
          data: { id: uuidv7(), orgId, name: 'Existing game', createdById: owner.userId },
        }),
      );
    }
    const last = ids.at(-1)!;
    await withTenant(t.db, last, (tx) =>
      tx.billingAccount.create({
        data: {
          orgId: last,
          plan: 'CREATOR',
          status: 'ACTIVE',
          periodStart: new Date(),
          periodEnd: new Date(Date.now() + 30 * 86400000),
        },
      }),
    );
    const allowance = await call(t, owner, 'GET', `/v1/orgs/${ids[0]}/projects/allowance`);
    expect(allowance.statusCode, allowance.body).toBe(200);
    expect(allowance.json()).toMatchObject({ plan: 'CREATOR', used: 51, canAdd: false });
    const refused = await call(t, owner, 'POST', `/v1/orgs/${ids[0]}/projects`, {
      name: 'Over quota',
    });
    expect(refused.statusCode, refused.body).toBe(402);
  });

  it('returns server defaults and persists authorized automation switches', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const policy = await call(t, owner, 'GET', `/v1/orgs/${orgId}/plan-policy`);
    expect(policy.statusCode, policy.body).toBe(200);
    expect(policy.json()).toMatchObject({
      id: 'FREE',
      name: 'Free',
      messagesPerMonth: 30,
      funnelGroupsPerGame: 1,
      experimentsPerGame: 1,
      historyDays: 14,
      brain: true,
      monitoring: true,
    });
    const save = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/automation`, {
      brain: false,
      monitoring: false,
    });
    expect(save.statusCode, save.body).toBe(200);
    const reread = await call(t, owner, 'GET', `/v1/orgs/${orgId}/plan-policy`);
    expect(reread.json()).toMatchObject({ brain: false, monitoring: false });
    const other = await signup(t);
    expect(
      (
        await call(t, other, 'PUT', `/v1/orgs/${orgId}/automation`, {
          brain: true,
          monitoring: true,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await call(t, owner, 'PUT', `/v1/orgs/${orgId}/automation`, {
          brain: true,
          monitoring: true,
          messagesPerMonth: 999,
        })
      ).statusCode,
    ).toBe(400);
  });
});
