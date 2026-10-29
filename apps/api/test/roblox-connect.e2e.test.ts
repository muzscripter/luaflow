import { MockRobloxAdapter } from '@luaflow/connections';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

/** What Roblox reports as picked on its consent screen, set per test. */
let grant: string[] | 'all' | Error = 'all';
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

async function slugOf(client: Client, orgId: string) {
  const orgs = await call(t, client, 'GET', '/v1/orgs');
  const items = orgs.json<{ items: { org: { id: string; slug: string } }[] }>().items;
  return items.find((item) => item.org.id === orgId)?.org.slug ?? '';
}

async function start(client: Client, orgId: string, returnTo: string, projectId?: string) {
  const response = await call(
    t,
    client,
    'POST',
    `/v1/orgs/${orgId}/connections/roblox/oauth/start`,
    {
      returnTo,
      ...(projectId ? { projectId } : {}),
    },
  );
  expect(response.statusCode, response.body).toBe(200);
  return new URL(response.json<{ authorizationUrl: string }>().authorizationUrl);
}

async function callback(client: Client, url: URL, extra = '') {
  const response = await t.http.inject({
    method: 'GET',
    url: `${url.pathname}${url.search}${extra}`,
    headers: { cookie: client.cookie },
  });
  expect(response.statusCode).toBe(303);
  return new URL(String(response.headers.location));
}

async function connect(client: Client, orgId: string, returnTo: string, projectId?: string) {
  return callback(client, await start(client, orgId, returnTo, projectId));
}

async function grantedUniverses(client: Client, orgId: string) {
  const list = await call(t, client, 'GET', `/v1/orgs/${orgId}/connections`);
  const items = list.json<{
    items: { scopes: { scope: string; universeId: string | null }[] }[];
  }>().items;
  return (items[0]?.scopes ?? [])
    .filter((s) => s.scope === 'oauth:granted-universe')
    .map((s) => s.universeId)
    .sort();
}

async function projects(client: Client, orgId: string) {
  const list = await call(t, client, 'GET', `/v1/orgs/${orgId}/projects`);
  return list.json<{
    items: { id: string; name: string; status: string; robloxUniverseId: string | null }[];
  }>().items;
}

describe('Roblox connect flow', () => {
  it('adds picked games, and reconnecting with game B keeps game A', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const slug = await slugOf(owner, orgId);
    const [a, b] = [universe(), universe()];

    grant = [a];
    const first = await connect(owner, orgId, `/app/${slug}/experiences`);
    expect(first.pathname).toBe(`/app/${slug}/experiences`);
    expect(first.searchParams.get('connected')).toBeTruthy();

    grant = [b];
    await connect(owner, orgId, `/app/${slug}/experiences`);
    expect(await grantedUniverses(owner, orgId)).toEqual([a, b].sort());
    const games = await projects(owner, orgId);
    expect(games.map((p) => p.robloxUniverseId).sort()).toEqual([a, b].sort());
    expect(games.find((p) => p.robloxUniverseId === a)?.name).toBe(`Demo experience ${a}`);
    expect(games.every((p) => p.status === 'ACTIVE')).toBe(true);
  });

  it('keeps the list when Roblox says "all" or fails', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const slug = await slugOf(owner, orgId);
    const a = universe();
    grant = [a];
    await connect(owner, orgId, `/app/${slug}/integrations`);

    grant = 'all';
    await connect(owner, orgId, `/app/${slug}/integrations`);
    expect(await grantedUniverses(owner, orgId)).toEqual([a]);

    grant = new Error('Roblox is down');
    await connect(owner, orgId, `/app/${slug}/integrations`);
    expect(await grantedUniverses(owner, orgId)).toEqual([a]);
    expect(t.logs.join('\n')).toContain('kept the stored list');
  });

  it('restores an archived game that was picked, with an audit entry', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const slug = await slugOf(owner, orgId);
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
    await connect(owner, orgId, `/app/${slug}/experiences`);
    const game = (await projects(owner, orgId)).find((p) => p.id === projectId);
    expect(game?.status).toBe('ACTIVE');
    const audit = await t.db.auditLog.findFirst({
      where: { orgId, action: 'project.restored_by_connect', targetId: projectId },
    });
    expect(audit).not.toBeNull();
  });

  it('returns to the start page, with an error code when it fails', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const slug = await slugOf(owner, orgId);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Game' });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    const page = `/app/${slug}/experiences/${projectId}/integration`;

    grant = [];
    const ok = await connect(owner, orgId, page, projectId);
    expect(ok.pathname).toBe(page);
    expect(ok.searchParams.get('connection_error')).toBeNull(); // the start game is linked

    const denied = await start(owner, orgId, page);
    const url = new URL(denied);
    url.searchParams.delete('code');
    url.searchParams.set('error', 'access_denied');
    const back = await callback(owner, url);
    expect(back.pathname).toBe(page);
    expect(back.searchParams.get('connection_error')).toBe('denied');
    expect(t.logs.join('\n')).not.toContain(url.searchParams.get('state') ?? 'state');

    grant = [];
    const none = await connect(owner, orgId, `/app/${slug}/integrations`);
    expect(none.searchParams.get('connection_error')).toBe('no_universes');
  });

  it('keeps one open flow per member: a new start replaces the old one', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const slug = await slugOf(owner, orgId);
    const old = await start(owner, orgId, `/app/${slug}/integrations`);
    await start(owner, orgId, `/app/${slug}/integrations`);
    const back = await callback(owner, old);
    expect(back.searchParams.get('connection_error')).toBe('state_expired');
  });

  it('restores an archived game from its endpoint, and offers it as Restore in addable', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const slug = await slugOf(owner, orgId);
    const a = universe();
    grant = [a];
    await connect(owner, orgId, `/app/${slug}/experiences`);
    const game = (await projects(owner, orgId))[0]!;
    await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/projects/${game.id}`, { status: 'ARCHIVED' });

    const addable = await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/addable`);
    expect(
      addable.json<{ items: { universeId: string; archivedProjectId: string | null }[] }>().items,
    ).toContainEqual(expect.objectContaining({ universeId: a, archivedProjectId: game.id }));

    const stranger = await signup(t);
    await createOrg(t, stranger);
    expect(
      (await call(t, stranger, 'POST', `/v1/orgs/${orgId}/projects/${game.id}/restore`)).statusCode,
    ).toBe(404);
    const restored = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects/${game.id}/restore`);
    expect(restored.statusCode, restored.body).toBe(200);
    expect(restored.json<{ project: { status: string } }>().project.status).toBe('ACTIVE');
  });
});
