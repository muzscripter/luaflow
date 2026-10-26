import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('game health API', () => {
  it('explains what is missing and refuses to refresh until analytics can be read', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    const base = `/v1/orgs/${orgId}/projects/${projectId}/health`;

    const overview = await call(t, owner, 'GET', base);
    expect(overview.statusCode).toBe(200);
    expect(overview.json()).toMatchObject({
      availability: { state: 'needs_universe' },
      report: null,
    });

    const refresh = await call(t, owner, 'POST', `${base}/refresh`);
    expect(refresh.statusCode).toBe(409);

    const stranger = await signup(t);
    expect((await call(t, stranger, 'GET', base)).statusCode).toBe(404);
  });
});
