import { randomBytes } from 'node:crypto';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('SDK update notice', () => {
  it('lists games whose servers run an older SDK, only to the studio', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const game = async (name: string, sdkVersion: string | null) => {
      const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name });
      const projectId = created.json<{ project: { id: string } }>().project.id;
      await withTenant(t.db, orgId, (tx) =>
        tx.analyticsSettings.create({
          data: { orgId, projectId, playerSalt: randomBytes(32), sdkVersion },
        }),
      );
      return projectId;
    };
    const old = await game('Old servers', '0.0.1');
    await game('Current servers', '999.0.0');
    await game('No events yet', null);

    const response = await call(t, owner, 'GET', `/v1/orgs/${orgId}/analytics/sdk/updates`);
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json<{ latestSdkVersion: string; items: { projectId: string }[] }>();
    expect(body.latestSdkVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(body.items).toEqual([
      { projectId: old, projectName: 'Old servers', sdkVersion: '0.0.1' },
    ]);

    const stranger = await signup(t);
    await createOrg(t, stranger);
    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${orgId}/analytics/sdk/updates`)).statusCode,
    ).toBe(404);
  });
});
