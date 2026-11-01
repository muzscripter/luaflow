import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  // Inline jobs, so capability discovery runs inside the request's process.
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Store {
  gamePasses: { state: string; detail: string; items: { id: string; name: string }[] };
  developerProducts: { state: string; items: { id: string; priceInRobux: number | null }[] };
  fetchedAt: string | null;
  isMock: boolean;
}

async function project(owner: Client, orgId: string, universeId?: string) {
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
    name: 'Tower Rush',
    ...(universeId ? { robloxUniverseId: universeId } : {}),
  });
  expect(created.statusCode, created.body).toBe(201);
  return created.json<{ project: { id: string } }>().project.id;
}

/** Links the labelled mock Roblox connection and waits until the store can be read. */
async function connect(owner: Client, orgId: string, projectId: string) {
  const orgs = await call(t, owner, 'GET', '/v1/orgs');
  const slug =
    orgs
      .json<{ items: { org: { id: string; slug: string } }[] }>()
      .items.find((item) => item.org.id === orgId)?.org.slug ?? '';
  const start = await call(t, owner, 'POST', `/v1/orgs/${orgId}/connections/roblox/oauth/start`, {
    projectId,
    returnTo: `/app/${slug}/integrations`,
  });
  expect(start.statusCode, start.body).toBe(200);
  const url = new URL(start.json<{ authorizationUrl: string }>().authorizationUrl);
  await t.http.inject({
    method: 'GET',
    url: `${url.pathname}${url.search}`,
    headers: { cookie: owner.cookie },
  });
  for (let i = 0; i < 100; i++) {
    const store = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/store?projectId=${projectId}`)
    ).json<Store>();
    if (store.gamePasses.state === 'ready' && store.developerProducts.state === 'ready') {
      return store;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('the store never became readable');
}

describe('game store API', () => {
  it('lists game passes and developer products from Roblox, labelled as demo data', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await project(owner, orgId, String(Math.floor(Math.random() * 1e9) + 1));

    const before = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/store?projectId=${projectId}`)
    ).json<Store>();
    expect(before.gamePasses.state).toBe('needs_connection');
    expect(before.fetchedAt).toBeNull();

    const store = await connect(owner, orgId, projectId);
    expect(store.isMock).toBe(true);
    expect(store.fetchedAt).not.toBeNull();
    expect(store.gamePasses.items.map((item) => item.id)).toContain('99887766');
    expect(store.gamePasses.items[0]?.name).toMatch(/\(demo\)$/);
    expect(store.developerProducts.items[0]).toMatchObject({ id: '1180042', priceInRobux: 25 });

    const again = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/store?projectId=${projectId}&refresh=1`,
    );
    expect(again.statusCode, again.body).toBe(200);
  });

  it('asks for a universe id first', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await project(owner, orgId);
    const store = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/store?projectId=${projectId}`)
    ).json<Store>();
    expect(store.gamePasses.state).toBe('needs_universe');
    expect(store.developerProducts.state).toBe('needs_universe');
  });

  it('rejects unknown query keys', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await project(owner, orgId);
    const bad = await call(t, owner, 'GET', `/v1/orgs/${orgId}/store?projectId=${projectId}&x=1`);
    expect(bad.statusCode).toBe(400);
  });

  it('hides another studio’s game (404), even through a studio the caller belongs to', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await project(owner, orgId, String(Math.floor(Math.random() * 1e9) + 1));
    await connect(owner, orgId, projectId);

    const outsider = await signup(t);
    const outsiderOrg = await createOrg(t, outsider);
    const direct = await call(t, outsider, 'GET', `/v1/orgs/${orgId}/store?projectId=${projectId}`);
    expect(direct.statusCode).toBe(404);
    const viaOwnOrg = await call(
      t,
      outsider,
      'GET',
      `/v1/orgs/${outsiderOrg}/store?projectId=${projectId}`,
    );
    expect(viaOwnOrg.statusCode).toBe(404);
  });
});
