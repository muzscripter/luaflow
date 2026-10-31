import { base32Decode, totpCode, totpStep } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  PASSWORD,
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

function post(url: string, payload: unknown, app: TestApp = t) {
  return app.http.inject({
    method: 'POST',
    url,
    headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
    payload: payload as Record<string, unknown>,
  });
}

/** The code for the next time step: still accepted (drift window) and not yet used. */
const nextCode = (secret: Buffer) => totpCode(secret, totpStep(new Date()) + 1);

async function enroll(client: Client, app: TestApp = t) {
  const setup = await call(app, client, 'POST', '/v1/auth/mfa/setup');
  expect(setup.statusCode).toBe(201);
  const { secret, uri } = setup.json<{ secret: string; uri: string }>();
  expect(uri).toMatch(/^otpauth:\/\/totp\//);
  const key = base32Decode(secret);
  const confirm = await call(app, client, 'POST', '/v1/auth/mfa/confirm', {
    code: totpCode(key, totpStep(new Date())),
  });
  expect(confirm.statusCode).toBe(200);
  return { key, codes: confirm.json<{ recoveryCodes: string[] }>().recoveryCodes };
}

describe('two-step sign-in API', () => {
  it('enrolls, then requires a code at login', async () => {
    const client = await signup(t);
    expect((await call(t, client, 'GET', '/v1/auth/mfa')).json()).toMatchObject({
      enabled: false,
      available: true,
      pendingSetup: false,
    });
    const started = await call(t, client, 'POST', '/v1/auth/mfa/setup');
    expect(started.statusCode).toBe(201);
    expect((await call(t, client, 'GET', '/v1/auth/mfa')).json()).toMatchObject({
      enabled: false,
      pendingSetup: true,
    });
    const key = base32Decode(started.json<{ secret: string }>().secret);
    const confirm = await call(t, client, 'POST', '/v1/auth/mfa/confirm', {
      code: totpCode(key, totpStep(new Date())),
    });
    expect(confirm.statusCode).toBe(200);
    const codes = confirm.json<{ recoveryCodes: string[] }>().recoveryCodes;
    expect(codes).toHaveLength(10);
    expect((await call(t, client, 'GET', '/v1/auth/mfa')).json()).toMatchObject({
      enabled: true,
      pendingSetup: false,
      recoveryCodesRemaining: 10,
    });

    const login = await post('/v1/auth/login', { email: client.email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    expect(login.headers['set-cookie']).toBeUndefined();
    const challenge = login.json<{ mfaRequired: boolean; challengeToken: string }>();
    expect(challenge.mfaRequired).toBe(true);

    const wrong = await post('/v1/auth/mfa/login', {
      challengeToken: challenge.challengeToken,
      code: '000000',
    });
    expect(wrong.statusCode).toBe(400);
    const ok = await post('/v1/auth/mfa/login', {
      challengeToken: challenge.challengeToken,
      code: codes[1],
    });
    expect(ok.statusCode).toBe(200);
    expect(String(ok.headers['set-cookie'])).toContain('lf_session=');
  });

  it('turns off with password and code, and needs a session for management', async () => {
    const client = await signup(t);
    const { key } = await enroll(client);
    const bad = await call(t, client, 'POST', '/v1/auth/mfa/disable', {
      password: 'not the password',
      code: nextCode(key),
    });
    expect(bad.statusCode).toBe(400);
    const regenerated = await call(t, client, 'POST', '/v1/auth/mfa/recovery-codes', {
      code: nextCode(key),
    });
    expect(regenerated.json<{ recoveryCodes: string[] }>().recoveryCodes).toHaveLength(10);
    // That step is now used, so turn it off with one of the new recovery codes.
    const fresh = regenerated.json<{ recoveryCodes: string[] }>().recoveryCodes;
    const off = await call(t, client, 'POST', '/v1/auth/mfa/disable', {
      password: PASSWORD,
      code: fresh[0],
    });
    expect(off.statusCode).toBe(204);
    const login = await post('/v1/auth/login', { email: client.email, password: PASSWORD });
    expect(login.json()).not.toHaveProperty('mfaRequired');

    expect((await call(t, null, 'GET', '/v1/auth/mfa')).statusCode).toBe(401);
    expect((await call(t, null, 'POST', '/v1/auth/mfa/setup')).statusCode).toBe(401);
  });

  it('never logs secrets or codes', async () => {
    const client = await signup(t);
    const { codes } = await enroll(client);
    const logs = t.logs.join('\n');
    expect(logs).not.toContain(codes[0]);
    expect(logs).not.toMatch(/otpauth:/);
  });

  it('reports unavailable and refuses setup when there is no key service', async () => {
    const bare = await startTestApp({}, { kms: null });
    try {
      const client = await signup(bare);
      expect((await call(bare, client, 'GET', '/v1/auth/mfa')).json()).toMatchObject({
        available: false,
        enabled: false,
        pendingSetup: false,
      });
      const setup = await call(bare, client, 'POST', '/v1/auth/mfa/setup');
      expect(setup.statusCode).toBe(503);
      expect(setup.json()).toMatchObject({
        error: { code: 'provider_unavailable' },
      });
    } finally {
      await bare.close();
    }
  });

  it('requires owners to keep two-step on and blocks privileged org actions until enrolled', async () => {
    const gated = await startTestApp({ MFA_REQUIRE_PRIVILEGED: 'true' });
    try {
      const owner = await signup(gated);
      const orgId = await createOrg(gated, owner);
      const me = await call(gated, owner, 'GET', '/v1/auth/me');
      expect(me.json()).toMatchObject({
        mfaEnabled: false,
        privilegedMfaRequired: true,
        privilegedMfaEnforced: true,
      });
      const blocked = await call(gated, owner, 'PATCH', `/v1/orgs/${orgId}`, {
        name: 'Renamed',
      });
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json()).toMatchObject({
        error: { code: 'mfa_required', message: expect.stringMatching(/two-step/i) },
      });
      // Reads are gated the same way: still 403, with the distinct code and no data.
      for (const path of [`/v1/orgs/${orgId}/projects`, `/v1/orgs/${orgId}/members`]) {
        const read = await call(gated, owner, 'GET', path);
        expect(read.statusCode).toBe(403);
        expect(read.json()).toEqual({
          error: {
            code: 'mfa_required',
            message: expect.any(String),
            requestId: expect.any(String),
          },
        });
      }
      // Membership is checked first: a stranger still gets 404, not the two-step hint.
      const stranger = await signup(gated);
      const strangerRead = await call(gated, stranger, 'GET', `/v1/orgs/${orgId}/projects`);
      expect(strangerRead.statusCode).toBe(404);

      const { key } = await enroll(owner, gated);
      expect((await call(gated, owner, 'GET', '/v1/auth/me')).json()).toMatchObject({
        mfaEnabled: true,
        privilegedMfaRequired: true,
      });
      expect(
        (await call(gated, owner, 'PATCH', `/v1/orgs/${orgId}`, { name: 'Renamed Studio' }))
          .statusCode,
      ).toBe(200);
      expect((await call(gated, owner, 'GET', `/v1/orgs/${orgId}/projects`)).statusCode).toBe(200);

      const refuseOff = await call(gated, owner, 'POST', '/v1/auth/mfa/disable', {
        password: PASSWORD,
        code: nextCode(key),
      });
      expect(refuseOff.statusCode).toBe(403);
    } finally {
      await gated.close();
    }
  });

  it('reports the gate as off when the server does not require two-step', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    expect((await call(t, owner, 'GET', '/v1/auth/me')).json()).toMatchObject({
      mfaEnabled: false,
      privilegedMfaEnforced: false,
    });
    expect((await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects`)).statusCode).toBe(200);
  });
});
