import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  lastMailToken,
  signup,
  startTestApp,
  WEB_ORIGIN,
  type Client,
  type TestApp,
} from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function slugOf(client: Client, orgId: string) {
  const orgs = await call(t, client, 'GET', '/v1/orgs');
  const items = orgs.json<{ items: { org: { id: string; slug: string } }[] }>().items;
  return items.find((item) => item.org.id === orgId)?.org.slug ?? '';
}

async function experience(client: Client, orgId: string) {
  const response = await call(t, client, 'POST', `/v1/orgs/${orgId}/projects`, {
    name: 'Shop',
    robloxUniverseId: String(Math.floor(Math.random() * 1e9) + 1),
  });
  return response.json<{ project: { id: string } }>().project.id;
}

describe('Roblox connections API (mock adapter)', () => {
  it('runs the OAuth flow end to end and labels the result as mock', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const slug = await slugOf(owner, orgId);
    const projectId = await experience(owner, orgId);
    const start = await call(t, owner, 'POST', `/v1/orgs/${orgId}/connections/roblox/oauth/start`, {
      projectId,
      returnTo: `/app/${slug}/integrations`,
    });
    expect(start.statusCode).toBe(200);
    const authorizationUrl = new URL(start.json<{ authorizationUrl: string }>().authorizationUrl);
    expect(authorizationUrl.pathname).toBe('/v1/connections/roblox/oauth/callback');

    const callback = await t.http.inject({
      method: 'GET',
      url: `${authorizationUrl.pathname}${authorizationUrl.search}`,
      headers: { cookie: owner.cookie },
    });
    expect(callback.statusCode).toBe(303);
    const location = new URL(String(callback.headers.location));
    expect(location.origin).toBe(WEB_ORIGIN);
    expect(location.pathname).toBe(`/app/${slug}/integrations`);
    const connectionId = location.searchParams.get('connected');
    expect(connectionId).toBeTruthy();

    const list = await call(t, owner, 'GET', `/v1/orgs/${orgId}/connections`);
    const body = list.json<{
      items: { id: string; isMock: boolean; projectIds: string[]; status: string }[];
      options: { mock: boolean; oauth: boolean };
    }>();
    expect(body.options).toMatchObject({ mock: true, oauth: true });
    expect(body.items[0]).toMatchObject({ id: connectionId, isMock: true, status: 'ACTIVE' });
    expect(body.items[0]?.projectIds).toEqual([projectId]);
    expect(list.body).not.toMatch(/mock_(at|rt)_/);
    expect(t.jobs.sent.some((job) => job.type === 'connections.discover')).toBe(true);

    // The same callback cannot be replayed.
    const replay = await t.http.inject({
      method: 'GET',
      url: `${authorizationUrl.pathname}${authorizationUrl.search}`,
      headers: { cookie: owner.cookie },
    });
    expect(String(replay.headers.location)).toContain('connection_error=invalid_state');
  });

  it('sends a callback without a session to the login page', async () => {
    const response = await t.http.inject({
      method: 'GET',
      url: '/v1/connections/roblox/oauth/callback?code=mock_x&state=y',
    });
    expect(response.statusCode).toBe(303);
    expect(String(response.headers.location)).toBe(`${WEB_ORIGIN}/login?next=%2Fapp`);
  });

  it('adds an API key without ever echoing or logging it', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const apiKey = `mock-${randomUUID()}-${randomUUID()}`;
    const response = await call(t, owner, 'POST', `/v1/orgs/${orgId}/connections/api-keys`, {
      label: 'Studio key',
      apiKey,
    });
    expect(response.statusCode).toBe(201);
    expect(response.body).not.toContain(apiKey);
    const list = await call(t, owner, 'GET', `/v1/orgs/${orgId}/connections`);
    expect(list.body).not.toContain(apiKey);
    expect(t.logs.join('\n')).not.toContain(apiKey);

    const bad = await call(t, owner, 'POST', `/v1/orgs/${orgId}/connections/api-keys`, {
      label: 'Wrong',
      apiKey: 'x'.repeat(30),
    });
    expect(bad.statusCode).toBe(400);
  });

  it('enforces roles and tenant isolation', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/connections/api-keys`, {
      label: 'Key',
      apiKey: `mock-${randomUUID()}-${randomUUID()}`,
    });
    const id = created.json<{ connection: { id: string } }>().connection.id;

    const stranger = await signup(t);
    const otherOrg = await createOrg(t, stranger);
    for (const [method, url] of [
      ['GET', `/v1/orgs/${orgId}/connections`],
      ['DELETE', `/v1/orgs/${orgId}/connections/${id}`],
      ['DELETE', `/v1/orgs/${otherOrg}/connections/${id}`],
      ['POST', `/v1/orgs/${otherOrg}/connections/${id}/discover`],
    ] as const) {
      expect((await call(t, stranger, method, url)).statusCode, `${method} ${url}`).toBe(404);
    }

    const developer = await signup(t);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: developer.email,
      role: 'DEVELOPER',
    });
    const token = lastMailToken(t, 'invitation');
    expect((await call(t, developer, 'POST', '/v1/invitations/accept', { token })).statusCode).toBe(
      200,
    );
    expect((await call(t, developer, 'GET', `/v1/orgs/${orgId}/connections`)).statusCode).toBe(200);
    // Re-checking only reads from Roblox, so anyone who can see connections may ask for it.
    expect(
      (await call(t, developer, 'POST', `/v1/orgs/${orgId}/connections/${id}/discover`)).statusCode,
    ).toBe(202);
    for (const [method, url, body] of [
      ['DELETE', `/v1/orgs/${orgId}/connections/${id}`, undefined],
      [
        'POST',
        `/v1/orgs/${orgId}/connections/api-keys`,
        { label: 'Mine', apiKey: `mock-${randomUUID()}-${randomUUID()}` },
      ],
      [
        'POST',
        `/v1/orgs/${orgId}/connections/roblox/oauth/start`,
        { returnTo: '/app/x/integrations' },
      ],
    ] as const) {
      expect((await call(t, developer, method, url, body)).statusCode, `${method} ${url}`).toBe(
        403,
      );
    }

    const revoke = await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/connections/${id}`);
    expect(revoke.statusCode).toBe(204);
    const after = await call(t, owner, 'GET', `/v1/orgs/${orgId}/connections`);
    expect(after.json<{ items: { status: string }[] }>().items[0]?.status).toBe('REVOKED');
  });
});
