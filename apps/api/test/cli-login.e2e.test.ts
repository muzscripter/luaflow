import { hashToken } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';
import { grantBeta, setPlan } from './plans.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

function cli(path: string, body?: unknown, secret?: string) {
  return t.http.inject({
    method: body === undefined && path === 'me' ? 'GET' : 'POST',
    url: `/v1/cli/${path}`,
    headers: {
      ...(secret ? { authorization: `Bearer ${secret}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { payload: body as Record<string, unknown> }),
  });
}

async function start() {
  const response = await cli('login', { deviceName: 'muz-pc', os: 'windows', cliVersion: '0.3.0' });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ deviceCode: string; userCode: string; verifyUrl: string }>();
}

describe('shiplua sign-in with a link', () => {
  it('signs the CLI in once its owner approves, and the token works for chat and logout', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await setPlan(t, orgId, 'CREATOR');
    const started = await start();
    expect(started.verifyUrl).toMatch(/\/app\/cli\?code=[A-Z]{4}-[A-Z]{4}$/);
    expect((await cli('login/claim', { deviceCode: started.deviceCode })).json()).toEqual({
      status: 'pending',
    });

    // "Is this you?" shows the computer; a lower-case code without a dash still matches.
    const typed = started.userCode.replace('-', '').toLowerCase();
    const info = await call(t, owner, 'GET', `/v1/orgs/${orgId}/cli/logins/${typed}`);
    expect(info.statusCode, info.body).toBe(200);
    expect(info.json()).toMatchObject({
      login: {
        userCode: started.userCode,
        deviceName: 'muz-pc',
        os: 'windows',
        cliVersion: '0.3.0',
      },
    });

    const approve = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/cli/logins/${started.userCode}/approve`,
    );
    expect(approve.statusCode, approve.body).toBe(204);
    const claim = await cli('login/claim', { deviceCode: started.deviceCode });
    const body = claim.json<{ status: string; token: string; identity: { org: { id: string } } }>();
    expect(body.status).toBe('approved');
    expect(body.token).toMatch(/^shiplua_/);
    expect(body.identity.org.id).toBe(orgId);
    // Handed out once; only the hash is stored.
    expect((await cli('login/claim', { deviceCode: started.deviceCode })).json()).toEqual({
      status: 'expired',
    });
    const row = await t.db.agentToken.findUnique({ where: { tokenHash: hashToken(body.token) } });
    expect(row).toMatchObject({ orgId, label: 'shipLua CLI · muz-pc', scope: 'DRAFT' });
    const audit = await t.db.auditLog.findFirst({
      where: { orgId, action: 'cli.login_approved' },
    });
    expect(audit).not.toBeNull();

    const me = await cli('me', undefined, body.token);
    expect(me.statusCode, me.body).toBe(200);
    expect(me.json()).toMatchObject({ org: { id: orgId }, label: 'shipLua CLI · muz-pc' });
    const ai = await t.http.inject({
      method: 'GET',
      url: '/v1/cli/ai',
      headers: { authorization: `Bearer ${body.token}` },
    });
    expect(ai.statusCode, ai.body).toBe(200);

    // Signing in again on the same computer replaces the old token.
    const again = await start();
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/cli/logins/${again.userCode}/approve`);
    const second = (await cli('login/claim', { deviceCode: again.deviceCode })).json<{
      token: string;
    }>();
    expect((await cli('me', undefined, body.token)).statusCode).toBe(401);
    const revokedRow = await t.db.auditLog.findFirst({
      where: { orgId, action: 'agent_token.revoked', targetId: row?.id ?? '' },
    });
    expect(revokedRow).not.toBeNull();
    expect((await cli('me', undefined, second.token)).statusCode).toBe(200);

    expect((await cli('logout', undefined, second.token)).statusCode).toBe(204);
    expect((await cli('me', undefined, second.token)).statusCode).toBe(401);
  });

  it('stops at "Not me", refuses other studios and needs a session to approve', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const started = await start();

    // A stranger can't see or approve through someone else's studio.
    const stranger = await signup(t);
    await createOrg(t, stranger);
    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${orgId}/cli/logins/${started.userCode}`))
        .statusCode,
    ).toBe(404);
    expect(
      (await call(t, stranger, 'POST', `/v1/orgs/${orgId}/cli/logins/${started.userCode}/approve`))
        .statusCode,
    ).toBe(404);
    // No session: no approval.
    const anonymous = await t.http.inject({
      method: 'POST',
      url: `/v1/orgs/${orgId}/cli/logins/${started.userCode}/approve`,
    });
    expect([401, 403]).toContain(anonymous.statusCode);

    const deny = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/cli/logins/${started.userCode}/deny`,
    );
    expect(deny.statusCode, deny.body).toBe(204);
    expect((await cli('login/claim', { deviceCode: started.deviceCode })).json()).toEqual({
      status: 'denied',
    });
    // A decided code can't be approved later.
    expect(
      (await call(t, owner, 'POST', `/v1/orgs/${orgId}/cli/logins/${started.userCode}/approve`))
        .statusCode,
    ).toBe(404);
    expect((await cli('login/claim', { deviceCode: 'x'.repeat(43) })).json()).toEqual({
      status: 'expired',
    });
    expect((await cli('login', { deviceName: 'pc', extra: 1 })).statusCode).toBe(400);
  });

  it('turns the code down on Individual with an upgrade message', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const started = await start();

    const approve = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/cli/logins/${started.userCode}/approve`,
    );
    expect(approve.statusCode, approve.body).toBe(402);
    expect(approve.json()).toMatchObject({
      error: { code: 'plan_limit_reached', message: expect.stringContaining('Pro plan and up') },
    });
    // The waiting terminal stops polling instead of running out the clock, and gets no token.
    expect((await cli('login/claim', { deviceCode: started.deviceCode })).json()).toEqual({
      status: 'denied',
    });
  });

  it('signs beta testers in on Individual', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await grantBeta(t, orgId, owner.userId);
    const started = await start();
    const approve = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/cli/logins/${started.userCode}/approve`,
    );
    expect(approve.statusCode, approve.body).toBe(204);
    expect((await cli('login/claim', { deviceCode: started.deviceCode })).json()).toMatchObject({
      status: 'approved',
    });
  });
});
