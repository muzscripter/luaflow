import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('passkey routes', () => {
  it('hands out a single-use sign-in challenge without a session', async () => {
    const response = await call(t, null, 'POST', '/v1/auth/passkeys/login/options', {});
    expect(response.statusCode).toBe(200);
    const body = response.json<{ challengeId: string; options: { challenge: string } }>();
    expect(body.options.challenge.length).toBeGreaterThan(20);
    const row = await t.db.passkeyChallenge.findUniqueOrThrow({ where: { id: body.challengeId } });
    expect(row).toMatchObject({ purpose: 'login', userId: null, consumedAt: null });
  });

  it('refuses a sign-in with an unknown credential', async () => {
    const options = (await call(t, null, 'POST', '/v1/auth/passkeys/login/options', {})).json<{
      challengeId: string;
    }>();
    const response = await call(t, null, 'POST', '/v1/auth/passkeys/login', {
      challengeId: options.challengeId,
      credential: {
        id: 'bm90LWEta2V5',
        rawId: 'bm90LWEta2V5',
        type: 'public-key',
        response: {},
        clientExtensionResults: {},
      },
    });
    expect(response.statusCode).toBe(401);
  });

  it('needs a session to list, add or remove passkeys', async () => {
    expect((await call(t, null, 'GET', '/v1/auth/passkeys')).statusCode).toBe(401);
    expect((await call(t, null, 'POST', '/v1/auth/passkeys/register/options', {})).statusCode).toBe(
      401,
    );
    const client = await signup(t);
    expect((await call(t, client, 'GET', '/v1/auth/passkeys')).json()).toEqual([]);
    const register = await call(t, client, 'POST', '/v1/auth/passkeys/register/options', {});
    expect(register.statusCode).toBe(200);
    // Someone else's (or no) passkey reads as not found.
    expect((await call(t, client, 'DELETE', `/v1/auth/passkeys/${randomUUID()}`)).statusCode).toBe(
      404,
    );
  });
});
