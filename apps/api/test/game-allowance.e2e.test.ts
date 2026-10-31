import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('game allowance', () => {
  it('tells a member whether another game fits the plan, and hides it from others', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const response = await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/allowance`);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ used: 0, canAdd: expect.any(Boolean) });

    const stranger = await signup(t);
    await createOrg(t, stranger);
    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${orgId}/projects/allowance`)).statusCode,
    ).toBe(404);
  });
});
