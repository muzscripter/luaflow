import { MockRobloxAdapter, RobloxApiError } from '@luaflow/connections';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

/** What Roblox reports as picked on its consent screen, set per test. */
let grant: string[] | 'all' | Error = [];
class PickingRoblox extends MockRobloxAdapter {
  override grantedUniverses(): Promise<string[] | 'all'> {
    return grant instanceof Error ? Promise.reject(grant) : Promise.resolve(grant);
  }
}

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp(
    {},
    {
      roblox: new PickingRoblox(
        'http://localhost:4000/v1/connections/roblox/oauth/callback',
        'test',
      ),
    },
  );
});
afterAll(async () => {
  await t.close();
});

const universe = () => String(Math.floor(Math.random() * 1e12) + 1);

async function connect(client: Client, orgId: string) {
  const orgs = await call(t, client, 'GET', '/v1/orgs');
  const slug =
    orgs
      .json<{ items: { org: { id: string; slug: string } }[] }>()
      .items.find((item) => item.org.id === orgId)?.org.slug ?? '';
  const start = await call(t, client, 'POST', `/v1/orgs/${orgId}/connections/roblox/oauth/start`, {
    returnTo: `/app/${slug}/experiences`,
  });
  const url = new URL(start.json<{ authorizationUrl: string }>().authorizationUrl);
  const back = await t.http.inject({
    method: 'GET',
    url: `${url.pathname}${url.search}`,
    headers: { cookie: client.cookie },
  });
  expect(String(back.headers.location)).toContain('connected=');
}

async function addable(client: Client, orgId: string) {
  const response = await call(t, client, 'GET', `/v1/orgs/${orgId}/projects/addable`);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ items: { universeId: string; archivedProjectId?: string | null }[] }>()
    .items;
}

describe('Found on Roblox', () => {
  it('lists a picked game the studio archived, as Restore', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const a = universe();
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Old game',
      robloxUniverseId: a,
    });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/projects/${projectId}`, {
      status: 'ARCHIVED',
    });
    grant = [a];
    await connect(owner, orgId);
    expect(await addable(owner, orgId)).toContainEqual(
      expect.objectContaining({ universeId: a, archivedProjectId: projectId }),
    );
  });

  it('keeps picked games when Roblox fails, and lists the owner’s games for "*"', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const a = universe();
    grant = [a];
    await connect(owner, orgId);
    expect((await addable(owner, orgId)).map((i) => i.universeId)).toEqual([a]);

    grant = new RobloxApiError(503, 'unavailable', 'Roblox is down');
    await connect(owner, orgId);
    expect((await addable(owner, orgId)).map((i) => i.universeId)).toEqual([a]);
    expect(t.logs.join('\n')).toContain('kept the stored list');

    grant = 'all';
    await connect(owner, orgId);
    const ids = (await addable(owner, orgId)).map((i) => i.universeId);
    // The earlier pick is kept, and the account's own games (mock: 8000001, 8000002) are listed.
    expect(ids).toEqual(expect.arrayContaining([a, '8000001', '8000002']));
    const log = t.logs.join('\n');
    expect(log).toContain('"all":true');
    expect(log).toContain('grantedCount');
    expect(log).not.toMatch(/mock_(at|rt)_/);
  });
});
