import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  // The plan defaults: Free 1 game and 1 studio; Pro (CREATOR) 5 games across 3 studios.
  t = await startTestApp({ PLAN_LIMITS_OVERRIDE: '' });
});
afterAll(async () => {
  await t.close();
});

describe('plan limits on games and studios', () => {
  it('lets a Free account add one game and one studio, then asks to upgrade', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const first = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'One' });
    expect(first.statusCode).toBe(201);
    const second = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Two' });
    expect(second.statusCode).toBe(402);
    expect(second.json()).toMatchObject({
      error: {
        code: 'plan_limit_reached',
        message: 'Upgrade to add more games. Your Individual plan includes 1 game.',
      },
    });
    const studio = await call(t, owner, 'POST', '/v1/orgs', {
      name: 'Second studio',
      slug: `second-${Date.now()}`,
    });
    expect(studio.json()).toMatchObject({
      error: {
        code: 'plan_limit_reached',
        message: expect.stringContaining('Upgrade to add more studios'),
      },
    });
  });

  it('lets a Pro account add five games across its studios', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const now = new Date();
    await t.db.billingAccount.upsert({
      where: { orgId },
      create: {
        orgId,
        plan: 'CREATOR',
        status: 'ACTIVE',
        periodStart: now,
        periodEnd: new Date(now.getTime() + 30 * 86_400_000),
      },
      update: { plan: 'CREATOR', status: 'ACTIVE' },
    });
    for (const name of ['A', 'B', 'C', 'D', 'E']) {
      const added = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name });
      expect(added.statusCode).toBe(201);
    }
    const sixth = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'F' });
    expect(sixth.json()).toMatchObject({
      error: { message: 'Upgrade to add more games. Your Pro plan includes 5 games.' },
    });
  });
});
