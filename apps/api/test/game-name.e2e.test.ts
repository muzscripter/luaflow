import { DemoGames } from '@luaflow/site';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { showcaseGames: new DemoGames('test') });
});
afterAll(async () => {
  await t.close();
});

describe('game names', () => {
  it('uses Roblox’s name instead of a stand-in ("Experience" or "Universe <id>"), and keeps chosen names', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const universeId = String(Math.floor(Math.random() * 1e9) + 1);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: `Universe ${universeId}`,
      robloxUniverseId: universeId,
    });
    expect(created.statusCode, created.body).toBe(201);
    const name = created.json<{ project: { name: string } }>().project.name;
    expect(name).not.toBe(`Universe ${universeId}`);
    expect(name).toMatch(/^Sample experience/); // DemoGames names

    const live = await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/live`);
    expect(live.json<{ items: { name: string | null }[] }>().items[0]?.name).toBe(name);

    const fallback = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Experience',
      robloxUniverseId: String(Number(universeId) + 2),
    });
    expect(fallback.json<{ project: { name: string } }>().project.name).toMatch(
      /^Sample experience/,
    );

    const chosen = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'My own name',
      robloxUniverseId: String(Number(universeId) + 1),
    });
    expect(chosen.json<{ project: { name: string } }>().project.name).toBe('My own name');
  });
});
