import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  lastMailToken,
  pairStudio,
  PASSWORD,
  sessionCookieFrom,
  signup,
  startTestApp,
  type Client,
  type TestApp,
  WEB_ORIGIN,
} from './helpers.js';
import { setPlan } from './plans.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

/** Another browser for the same account. */
async function login(client: Client): Promise<Client> {
  const response = await call(t, null, 'POST', '/v1/auth/login', {
    email: client.email,
    password: PASSWORD,
  });
  expect(response.statusCode, response.body).toBe(200);
  return {
    ...client,
    cookie: sessionCookieFrom(response),
    csrfToken: response.json<{ csrfToken: string }>().csrfToken,
  };
}

/** A CLI, plugin or AI tool call. Sent with an allowed Origin, so only the credential decides. */
function bearer(method: 'GET' | 'POST', url: string, secret: string) {
  return t.http.inject({
    method,
    url,
    headers: { origin: WEB_ORIGIN, authorization: `Bearer ${secret}` },
  });
}

/** Signs `shiplua` in on a computer called `deviceName`, approved by `client`. */
async function cliLogin(client: Client, orgId: string, deviceName: string): Promise<string> {
  const started = await t.http.inject({
    method: 'POST',
    url: '/v1/cli/login',
    headers: { 'content-type': 'application/json' },
    payload: { deviceName },
  });
  const { deviceCode, userCode } = started.json<{ deviceCode: string; userCode: string }>();
  const approved = await call(
    t,
    client,
    'POST',
    `/v1/orgs/${orgId}/cli/logins/${userCode}/approve`,
  );
  expect(approved.statusCode, approved.body).toBe(204);
  const claim = await t.http.inject({
    method: 'POST',
    url: '/v1/cli/login/claim',
    headers: { 'content-type': 'application/json' },
    payload: { deviceCode },
  });
  return claim.json<{ token: string }>().token;
}

async function aiToolToken(client: Client, orgId: string) {
  const response = await call(t, client, 'POST', `/v1/orgs/${orgId}/agent-tokens`, {
    label: 'Cursor',
    scope: 'READ',
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ secret: string; token: { id: string } }>();
}

async function invite(owner: Client, orgId: string, invitee: Client, role: string) {
  const response = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
    email: invitee.email,
    role,
  });
  expect(response.statusCode, response.body).toBe(201);
  const token = lastMailToken(t, 'invitation');
  const accepted = await call(t, invitee, 'POST', '/v1/invitations/accept', { token });
  expect(accepted.statusCode, accepted.body).toBe(200);
}

async function newProject(client: Client, orgId: string): Promise<string> {
  const created = await call(t, client, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Tycoon' });
  expect(created.statusCode, created.body).toBe(201);
  return created.json<{ project: { id: string } }>().project.id;
}

describe('Sign out everywhere else', () => {
  it('signs out other browsers and every CLI sign-in, and keeps this browser and AI tools', async () => {
    const a = await signup(t);
    const orgId = await createOrg(t, a);
    await setPlan(t, orgId, 'CREATOR');
    const laptop = await login(a);
    const phone = await login(a);
    const cli = await cliLogin(a, orgId, 'muz-pc');
    const tool = await aiToolToken(a, orgId);
    const b = await signup(t);
    expect((await bearer('GET', '/v1/cli/me', cli)).statusCode).toBe(200);

    const done = await call(t, a, 'POST', '/v1/auth/sessions/revoke-others');
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json()).toEqual({ sessions: 2, cliTokens: 1 });

    expect((await call(t, a, 'GET', '/v1/auth/me')).statusCode).toBe(200);
    expect((await call(t, laptop, 'GET', '/v1/auth/me')).statusCode).toBe(401);
    expect((await call(t, phone, 'GET', '/v1/auth/me')).statusCode).toBe(401);
    expect((await bearer('GET', '/v1/cli/me', cli)).statusCode).toBe(401);
    // A token made by hand for an AI tool is not a sign-in, and another account is untouched.
    const tokens = await call(t, a, 'GET', `/v1/orgs/${orgId}/agent-tokens`);
    const items = tokens.json<{ items: { id: string; status: string }[] }>().items;
    expect(items.find((item) => item.id === tool.token.id)?.status).toBe('ACTIVE');
    expect((await call(t, b, 'GET', '/v1/auth/me')).statusCode).toBe(200);

    const audit = await t.db.auditLog.findMany({
      where: { actorUserId: a.userId, metadata: { path: ['via'], equals: 'sign_out_others' } },
    });
    expect(audit.map((row) => row.action).sort()).toEqual([
      'agent_token.revoked',
      'auth.session.revoked',
      'auth.session.revoked',
    ]);
    // Nothing left to sign out the second time.
    expect((await call(t, a, 'POST', '/v1/auth/sessions/revoke-others')).json()).toEqual({
      sessions: 0,
      cliTokens: 0,
    });
  });

  it('needs a browser session with its CSRF token', async () => {
    const a = await signup(t);
    const orgId = await createOrg(t, a);
    await setPlan(t, orgId, 'CREATOR');
    const other = await login(a);
    const cli = await cliLogin(a, orgId, 'build-box');
    const tool = await aiToolToken(a, orgId);
    for (const secret of [cli, tool.secret]) {
      expect((await bearer('POST', '/v1/auth/sessions/revoke-others', secret)).statusCode).toBe(
        401,
      );
      expect((await bearer('GET', '/v1/auth/sessions', secret)).statusCode).toBe(401);
    }
    const noCsrf = await call(
      t,
      { ...a, csrfToken: 'wrong' },
      'POST',
      '/v1/auth/sessions/revoke-others',
    );
    expect(noCsrf.statusCode).toBe(403);
    expect((await call(t, other, 'GET', '/v1/auth/me')).statusCode).toBe(200);
    expect((await bearer('GET', '/v1/cli/me', cli)).statusCode).toBe(200);
  });
});

describe('Revoking one credential', () => {
  it('stops each kind of credential at once', async () => {
    const a = await signup(t);
    const orgId = await createOrg(t, a);
    await setPlan(t, orgId, 'CREATOR');
    const projectId = await newProject(a, orgId);
    const other = await login(a);
    const cli = await cliLogin(a, orgId, 'muz-mac');
    const tool = await aiToolToken(a, orgId);
    const plugin = await pairStudio(t, a, orgId, projectId);

    const sessions = await call(t, a, 'GET', '/v1/auth/sessions');
    const otherId = sessions
      .json<{ items: { id: string; current: boolean }[] }>()
      .items.find((item) => !item.current)!.id;
    expect((await call(t, a, 'DELETE', `/v1/auth/sessions/${otherId}`)).statusCode).toBe(204);
    expect((await call(t, other, 'GET', '/v1/auth/me')).statusCode).toBe(401);

    const tokens = await call(t, a, 'GET', `/v1/orgs/${orgId}/agent-tokens`);
    const cliId = tokens
      .json<{ items: { id: string; label: string }[] }>()
      .items.find((item) => item.label === 'shipLua CLI · muz-mac')!.id;
    expect((await call(t, a, 'DELETE', `/v1/orgs/${orgId}/agent-tokens/${cliId}`)).statusCode).toBe(
      204,
    );
    expect((await bearer('GET', '/v1/cli/me', cli)).statusCode).toBe(401);

    const toolGone = await call(t, a, 'DELETE', `/v1/orgs/${orgId}/agent-tokens/${tool.token.id}`);
    expect(toolGone.statusCode).toBe(204);
    expect((await bearer('GET', '/v1/cli/me', tool.secret)).statusCode).toBe(401);

    const studio = await call(t, a, 'GET', `/v1/orgs/${orgId}/studio/tokens`);
    const pluginId = studio.json<{ items: { id: string }[] }>().items[0]!.id;
    expect(
      (await call(t, a, 'DELETE', `/v1/orgs/${orgId}/studio/tokens/${pluginId}`)).statusCode,
    ).toBe(204);
    expect((await bearer('GET', '/v1/studio/me', plugin)).statusCode).toBe(401);

    for (const [action, targetId] of [
      ['auth.session.revoked', otherId],
      ['agent_token.revoked', cliId],
      ['agent_token.revoked', tool.token.id],
      ['studio.token_revoked', pluginId],
    ] as const) {
      expect(await t.db.auditLog.count({ where: { action, targetId } })).toBe(1);
    }
  });

  it("can't revoke another member's session or tokens", async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await setPlan(t, orgId, 'CREATOR');
    const projectId = await newProject(owner, orgId);
    const ownerCli = await cliLogin(owner, orgId, 'owner-pc');
    const ownerTool = await aiToolToken(owner, orgId);
    const ownerPlugin = await pairStudio(t, owner, orgId, projectId);
    const ownerSession = (await call(t, owner, 'GET', '/v1/auth/sessions')).json<{
      items: { id: string }[];
    }>().items[0]!.id;
    const ownerTokens = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/agent-tokens`))
      .json<{ items: { id: string }[] }>()
      .items.map((item) => item.id);
    const pluginId = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/studio/tokens`)).json<{
      items: { id: string }[];
    }>().items[0]!.id;

    // A developer in the same studio, and an outsider with a studio of their own.
    const dev = await signup(t);
    await invite(owner, orgId, dev, 'DEVELOPER');
    const outsider = await signup(t);
    const outsiderOrg = await createOrg(t, outsider);

    for (const attacker of [dev, outsider]) {
      const session = await call(t, attacker, 'DELETE', `/v1/auth/sessions/${ownerSession}`);
      expect(session.statusCode).toBe(404);
      expect(await call(t, attacker, 'POST', '/v1/auth/sessions/revoke-others')).toMatchObject({
        statusCode: 200,
      });
    }
    for (const tokenId of ownerTokens) {
      const viaOrg = await call(t, dev, 'DELETE', `/v1/orgs/${orgId}/agent-tokens/${tokenId}`);
      expect(viaOrg.statusCode).toBe(404);
      const outside = await call(
        t,
        outsider,
        'DELETE',
        `/v1/orgs/${orgId}/agent-tokens/${tokenId}`,
      );
      expect(outside.statusCode).toBe(404);
      const ownOrg = await call(
        t,
        outsider,
        'DELETE',
        `/v1/orgs/${outsiderOrg}/agent-tokens/${tokenId}`,
      );
      expect(ownOrg.statusCode).toBe(404);
    }
    // Developers see only their own tokens; another member's plugin needs studio.manage.
    const devList = await call(t, dev, 'GET', `/v1/orgs/${orgId}/agent-tokens`);
    expect(devList.json<{ items: unknown[] }>().items).toEqual([]);
    const devPlugin = await call(t, dev, 'DELETE', `/v1/orgs/${orgId}/studio/tokens/${pluginId}`);
    expect(devPlugin.statusCode).toBe(403);
    const outsiderPlugin = await call(
      t,
      outsider,
      'DELETE',
      `/v1/orgs/${orgId}/studio/tokens/${pluginId}`,
    );
    expect(outsiderPlugin.statusCode).toBe(404);
    expect((await call(t, outsider, 'GET', `/v1/orgs/${orgId}/studio/tokens`)).statusCode).toBe(
      404,
    );

    expect((await call(t, owner, 'GET', '/v1/auth/me')).statusCode).toBe(200);
    expect((await bearer('GET', '/v1/cli/me', ownerCli)).statusCode).toBe(200);
    expect((await bearer('GET', '/v1/cli/me', ownerTool.secret)).statusCode).toBe(200);
    expect((await bearer('GET', '/v1/studio/me', ownerPlugin)).statusCode).toBe(200);
  });
});

describe('Studio plugin tokens, mine filter', () => {
  it('lists only the caller’s own with mine=1 and keeps outsiders out', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await setPlan(t, orgId, 'CREATOR');
    const projectId = await newProject(owner, orgId);
    await pairStudio(t, owner, orgId, projectId);
    const admin = await signup(t);
    await invite(owner, orgId, admin, 'ADMIN');
    await pairStudio(t, admin, orgId, projectId);
    const outsider = await signup(t);
    await createOrg(t, outsider);

    const url = `/v1/orgs/${orgId}/studio/tokens`;
    const all = (await call(t, owner, 'GET', url)).json<{ items: { isMine: boolean }[] }>();
    expect(all.items.length).toBe(2);
    const mine = await call(t, owner, 'GET', `${url}?mine=1`);
    expect(mine.statusCode, mine.body).toBe(200);
    const items = mine.json<{ items: { isMine: boolean }[] }>().items;
    expect(items.length).toBe(1);
    expect(items.every((item) => item.isMine)).toBe(true);

    expect((await call(t, owner, 'GET', `${url}?mine=0`)).statusCode).toBe(400);
    expect((await call(t, owner, 'GET', `${url}?other=1`)).statusCode).toBe(400);
    expect((await call(t, outsider, 'GET', `${url}?mine=1`)).statusCode).toBe(404);
  });
});
