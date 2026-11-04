import type { StudioModuleId } from '@luaflow/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  pairStudio,
  signup,
  startTestApp,
  type Client,
  type TestApp,
} from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Studio {
  owner: Client;
  orgId: string;
  projectId: string;
}

async function studio(): Promise<Studio> {
  const owner = await signup(t);
  const orgId = await createOrg(t, owner);
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
  expect(created.statusCode, created.body).toBe(201);
  return { owner, orgId, projectId: created.json<{ project: { id: string } }>().project.id };
}

type Method = 'GET' | 'POST' | 'PUT';

/** Every module's routes: a read that answers 200, and a write sent with an empty body. */
function routes(
  s: Studio,
): Record<StudioModuleId, { reads: string[]; writes: [Method, string][] }> {
  const game = `/v1/orgs/${s.orgId}/projects/${s.projectId}`;
  const org = `/v1/orgs/${s.orgId}`;
  return {
    experiments: {
      reads: [`${game}/experiments`, `${game}/configs`],
      writes: [
        ['POST', `${game}/experiments`],
        ['POST', `${game}/configs`],
      ],
    },
    campaigns: { reads: [`${game}/funding`], writes: [['POST', `${game}/funding/budgets`]] },
    feedback: {
      reads: [`${game}/game-feedback`, `${game}/game-feedback/themes`, `${game}/feedback`],
      writes: [
        ['PUT', `${game}/game-feedback/settings`],
        ['POST', `${game}/feedback`],
      ],
    },
    playbook: { reads: [`${game}/playbook`], writes: [['PUT', `${game}/playbook/answers`]] },
    market: {
      reads: [`${org}/market/saved`, `${org}/market/saved-ids`],
      writes: [['POST', `${org}/market/saved`]],
    },
    liveops: { reads: [`${org}/liveops/events`], writes: [['POST', `${org}/liveops/events`]] },
    'launch-prep': { reads: [], writes: [] },
    valuation: { reads: [], writes: [] },
  };
}

async function setModule(s: Studio, id: StudioModuleId, enabled: boolean) {
  const res = await call(t, s.owner, 'PUT', `/v1/orgs/${s.orgId}/modules/${id}`, { enabled });
  expect(res.statusCode, res.body).toBe(200);
}

function expectOff(res: { statusCode: number; body: string; json: <T>() => T }, url: string) {
  expect(res.statusCode, `${url} ${res.body}`).toBe(403);
  expect(res.json<{ error: { code: string; message: string } }>().error).toMatchObject({
    code: 'module_disabled',
    message: 'This module is turned off for this studio.',
  });
}

const GUARDED: StudioModuleId[] = [
  'experiments',
  'campaigns',
  'feedback',
  'playbook',
  'market',
  'liveops',
];

describe('turned-off modules in the API', () => {
  it.each(GUARDED)(
    '%s: on 200, off module_disabled for reads and writes, on again 200',
    async (id) => {
      const s = await studio();
      const { reads, writes } = routes(s)[id];

      for (const url of reads) {
        const res = await call(t, s.owner, 'GET', url);
        expect(res.statusCode, `${url} ${res.body}`).toBe(200);
      }
      for (const [method, url] of writes) {
        // The guard lets it through; the empty body then fails validation.
        const res = await call(t, s.owner, method, url, {});
        expect(res.statusCode, `${url} ${res.body}`).toBe(400);
      }

      await setModule(s, id, false);
      for (const url of reads) expectOff(await call(t, s.owner, 'GET', url), url);
      for (const [method, url] of writes) expectOff(await call(t, s.owner, method, url, {}), url);
      // The Modules routes stay open, so it can be turned back on.
      expect((await call(t, s.owner, 'GET', `/v1/orgs/${s.orgId}/modules`)).statusCode).toBe(200);

      await setModule(s, id, true);
      for (const url of reads) {
        const res = await call(t, s.owner, 'GET', url);
        expect(res.statusCode, `${url} ${res.body}`).toBe(200);
      }
    },
  );

  it('answers non-members 404 before looking at modules, on or off', async () => {
    const s = await studio();
    const stranger = await signup(t);
    await createOrg(t, stranger);
    const all = routes(s);
    for (const enabled of [true, false]) {
      for (const id of GUARDED) {
        if (!enabled) await setModule(s, id, false);
        for (const url of all[id].reads) {
          const res = await call(t, stranger, 'GET', url);
          expect(res.statusCode, `${url} ${res.body}`).toBe(404);
        }
        for (const [method, url] of all[id].writes) {
          const res = await call(t, stranger, method, url, {});
          expect(res.statusCode, `${url} ${res.body}`).toBe(404);
        }
      }
    }
  });

  it("turning modules off in one studio leaves another studio's routes open", async () => {
    const a = await studio();
    const b = await studio();
    for (const id of GUARDED) await setModule(a, id, false);
    const forB = routes(b);
    for (const id of GUARDED) {
      for (const url of forB[id].reads) {
        const res = await call(t, b.owner, 'GET', url);
        expect(res.statusCode, `${url} ${res.body}`).toBe(200);
      }
    }
  });

  it('keeps Overview revenue reachable while Campaigns is off, without campaign data', async () => {
    const s = await studio();
    const url = `/v1/orgs/${s.orgId}/projects/${s.projectId}/revenue`;
    await setModule(s, 'campaigns', false);
    const res = await call(t, s.owner, 'GET', url);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json<{ revenue: { source: string } }>();
    expect(body.revenue.source).toBe('roblox_analytics_daily_revenue');
    expect(Object.keys(body)).toEqual(['revenue']);
    expect(res.body).not.toMatch(/budgets|spend|allocated/);
    // Campaign routes stay closed.
    const game = `/v1/orgs/${s.orgId}/projects/${s.projectId}`;
    expectOff(await call(t, s.owner, 'GET', `${game}/funding`), 'funding');
    expectOff(await call(t, s.owner, 'POST', `${game}/funding/budgets`, {}), 'budgets');
    const stranger = await signup(t);
    await createOrg(t, stranger);
    expect((await call(t, stranger, 'GET', url)).statusCode).toBe(404);
  });

  it('refuses A/B test routes of the Studio plugin while experiments are off', async () => {
    const s = await studio();
    const token = await pairStudio(t, s.owner, s.orgId, s.projectId);
    const list = () =>
      t.http.inject({
        method: 'GET',
        url: '/v1/studio/experiments',
        headers: { 'user-agent': 'RobloxStudio/WinInet', authorization: `Bearer ${token}` },
      });
    expect((await list()).statusCode).toBe(200);
    await setModule(s, 'experiments', false);
    expectOff(await list(), '/v1/studio/experiments');
    await setModule(s, 'experiments', true);
    expect((await list()).statusCode).toBe(200);
  });

  it('keeps game servers resolving configs while experiments are off', async () => {
    const s = await studio();
    const keyRes = await call(
      t,
      s.owner,
      'POST',
      `/v1/orgs/${s.orgId}/projects/${s.projectId}/analytics/sdk/keys`,
      { label: 'Live servers', environment: 'LIVE' },
    );
    expect(keyRes.statusCode, keyRes.body).toBe(201);
    const { secret } = keyRes.json<{ secret: string }>();
    const config = await call(
      t,
      s.owner,
      'POST',
      `/v1/orgs/${s.orgId}/projects/${s.projectId}/configs`,
      { key: 'max_pets', valueType: 'NUMBER', defaultValue: 3 },
    );
    expect(config.statusCode, config.body).toBe(201);
    await setModule(s, 'experiments', false);

    const resolved = await t.http.inject({
      method: 'POST',
      url: '/v1/ingest/resolve',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
      payload: { userIds: ['555'], build: '1.0.0' },
    });
    expect(resolved.statusCode, resolved.body).toBe(200);
    expect(resolved.json<{ defaults: Record<string, unknown> }>().defaults).toEqual({
      max_pets: 3,
    });
  });
});
