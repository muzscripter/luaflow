import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('plan policy API', () => {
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
