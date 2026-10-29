import { randomUUID } from 'node:crypto';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

async function experience(owner: Client) {
  const orgId = await createOrg(t, owner);
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby Run' });
  expect(created.statusCode, created.body).toBe(201);
  return { orgId, projectId: created.json<{ project: { id: string } }>().project.id };
}

async function key(owner: Client, orgId: string, projectId: string, environment: 'LIVE' | 'TEST') {
  const response = await call(
    t,
    owner,
    'POST',
    `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/keys`,
    {
      label: `${environment} servers`,
      environment,
    },
  );
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ secret: string; key: { id: string } }>();
}

function send(secret: string | null, events: unknown[], headers: Record<string, string> = {}) {
  return t.http.inject({
    method: 'POST',
    url: '/v1/ingest/events',
    headers: {
      'content-type': 'application/json',
      ...(secret ? { authorization: `Bearer ${secret}` } : {}),
      ...headers,
    },
    payload: {
      sdk: { name: 'shiplua-roblox', version: '0.1.0' },
      server: { placeId: '123', placeVersion: 7, build: '1.0.0', jobId: randomUUID() },
      players: { '555': { platform: 'desktop', country: 'GB' } },
      events,
    },
  });
}

const sessionEvents = () => {
  const ts = Date.now() - 5_000;
  return [
    { id: randomUUID(), category: 'session_start', name: 'Session:Start', ts, userId: '555' },
    { id: randomUUID(), category: 'purchase', name: 'GamePass:42', ts, userId: '555', value: 149 },
    {
      id: randomUUID(),
      category: 'session_end',
      name: 'Session:End',
      ts,
      userId: '555',
      value: 600,
    },
  ];
};

describe('SDK ingestion', () => {
  it('accepts live events once, rolls them up and reports SDK status', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await experience(owner);
    const before = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/status`,
    );
    expect(before.json<{ stage: string }>().stage).toBe('no_key');

    const { secret } = await key(owner, orgId, projectId, 'LIVE');
    expect(secret.startsWith('slk_live_')).toBe(true);
    const waiting = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/status`,
    );
    expect(waiting.json<{ stage: string }>().stage).toBe('waiting_for_first_event');

    const events = sessionEvents();
    const first = await send(secret, events);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ accepted: 3, duplicates: 0, rejected: [] });
    // The SDK retried the same batch: nothing is counted twice.
    const retry = await send(secret, events);
    expect(retry.json()).toMatchObject({ accepted: 0, duplicates: 3 });

    const players = await withTenant(t.db, orgId, (tx) =>
      tx.analyticsPlayer.findMany({ where: { orgId, projectId } }),
    );
    expect(players).toHaveLength(1);
    expect(players[0]).toMatchObject({
      sessions: 1,
      playtimeSeconds: 600,
      purchases: 1,
      robuxSpent: 149,
      country: 'GB',
    });
    // Stored as a salted hash, never the Roblox user id. (A random hash can contain "555", so
    // check the shape rather than the absence of those digits.)
    expect(players[0]?.playerKey).toMatch(/^[0-9a-f]{32}$/);

    const status = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/status`,
    );
    const body = status.json<{ stage: string; eventsToday: number; sdkVersion: string }>();
    expect(body.stage).toBe('receiving_events');
    expect(body.eventsToday).toBe(3);
    expect(body.sdkVersion).toBe('0.1.0');
  });

  it('keeps test events out of player totals and shows them in the live debugger', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await experience(owner);
    const { secret } = await key(owner, orgId, projectId, 'TEST');
    const sent = await send(secret, sessionEvents());
    expect(sent.json()).toMatchObject({ accepted: 3 });
    const players = await withTenant(t.db, orgId, (tx) =>
      tx.analyticsPlayer.count({ where: { orgId, projectId } }),
    );
    expect(players).toBe(0);
    const live = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/events?environment=TEST`,
    );
    expect(live.statusCode, live.body).toBe(200);
    const items = live.json<{ items: { category: string; player: string }[] }>().items;
    expect(items).toHaveLength(3);
    expect(items[0]?.player).toHaveLength(8);
    const status = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/status`,
    );
    expect(status.json<{ stage: string }>().stage).toBe('receiving_test_events');
  });

  it('refuses unknown, revoked and browser-originated keys and counts bad batches', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await experience(owner);
    const created = await key(owner, orgId, projectId, 'LIVE');
    expect((await send(null, sessionEvents())).statusCode).toBe(401);
    expect((await send('slk_live_nope', sessionEvents())).statusCode).toBe(401);
    expect(
      (await send(created.secret, sessionEvents(), { origin: 'https://evil.example' })).statusCode,
    ).toBe(403);

    const bad = await send(created.secret, [{ id: 'x' }], {});
    expect(bad.statusCode).toBe(200);
    expect(bad.json<{ rejected: unknown[] }>().rejected).toHaveLength(1);
    const status = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/status`,
    );
    expect(status.json<{ rejections: { reason: string }[] }>().rejections[0]?.reason).toMatch(
      /^invalid:/,
    );

    const revoked = await call(
      t,
      owner,
      'DELETE',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/keys/${created.key.id}`,
    );
    expect(revoked.statusCode, revoked.body).toBe(200);
    expect((await send(created.secret, sessionEvents())).statusCode).toBe(401);
  });

  it('resolves remote configs for joining players with the ingest key', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await experience(owner);
    const { secret } = await key(owner, orgId, projectId, 'LIVE');
    const config = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects/${projectId}/configs`, {
      key: 'max_pets',
      valueType: 'NUMBER',
      defaultValue: 3,
    });
    expect(config.statusCode, config.body).toBe(201);
    const resolve = (payload: unknown, auth: string | null = secret) =>
      t.http.inject({
        method: 'POST',
        url: '/v1/ingest/resolve',
        headers: {
          'content-type': 'application/json',
          ...(auth ? { authorization: `Bearer ${auth}` } : {}),
        },
        payload: payload as Record<string, unknown>,
      });
    const ok = await resolve({ userIds: ['555', '556'], build: '1.0.0' });
    expect(ok.statusCode, ok.body).toBe(200);
    const body = ok.json<{ defaults: Record<string, unknown>; players: Record<string, unknown> }>();
    expect(body.defaults).toEqual({ max_pets: 3 });
    expect(Object.keys(body.players).sort()).toEqual(['555', '556']);
    expect((await resolve({ userIds: ['555'] }, null)).statusCode).toBe(401);
    expect((await resolve({ userIds: ['abc'] })).statusCode).toBe(400);
    expect((await resolve({ userIds: ['1'], extra: true })).statusCode).toBe(400);
  });

  it('hides another studio’s experience', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await experience(owner);
    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    const direct = await call(
      t,
      stranger,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/status`,
    );
    expect(direct.statusCode).toBe(404);
    const crossed = await call(
      t,
      stranger,
      'GET',
      `/v1/orgs/${strangerOrg}/projects/${projectId}/analytics/sdk/status`,
    );
    expect(crossed.statusCode).toBe(404);
    const keyAttempt = await call(
      t,
      stranger,
      'POST',
      `/v1/orgs/${strangerOrg}/projects/${projectId}/analytics/sdk/keys`,
      {
        label: 'x',
        environment: 'LIVE',
      },
    );
    expect(keyAttempt.statusCode).toBe(404);
  });
});
