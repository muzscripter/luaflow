import { randomUUID } from 'node:crypto';
import { hashBetaCode } from '@luaflow/billing';
import type { IdentityProviderId } from '@luaflow/contracts';
import type { ExternalProfile, IdentityProviderPort } from '@luaflow/identity';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, signup, startTestApp, WEB_ORIGIN, type TestApp } from './helpers.js';

/** The "code" is the profile to return, so each test picks who signs in. */
class FakeProvider implements IdentityProviderPort {
  readonly profiles = new Map<string, ExternalProfile>();
  constructor(readonly id: IdentityProviderId) {}
  authorizationUrl(params: { state: string }) {
    return `https://${this.id}.example/authorize?state=${params.state}`;
  }
  complete(code: string): Promise<ExternalProfile> {
    const profile = this.profiles.get(code);
    return profile ? Promise.resolve(profile) : Promise.reject(new Error('bad code'));
  }
}

const roblox = new FakeProvider('roblox');
// Injected on purpose: even a configured Google client must not be offered or accepted.
const google = new FakeProvider('google');
let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { signInProviders: [roblox, google] });
});
afterAll(async () => {
  await t.close();
});

const cookieValue = (setCookie: string | string[] | undefined, name: string) => {
  const all = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const found = all.find((c) => c.startsWith(`${name}=`));
  return found?.split(';')[0];
};

async function startFlow(next = '/app/tasks') {
  const start = await t.http.inject({
    method: 'GET',
    url: `/v1/auth/oauth/roblox/start?next=${encodeURIComponent(next)}`,
  });
  expect(start.statusCode).toBe(302);
  const location = new URL(String(start.headers.location));
  expect(location.origin).toBe('https://roblox.example');
  const flow = cookieValue(start.headers['set-cookie'], '__Secure-lf_oauth');
  expect(flow).toBeDefined();
  return { state: location.searchParams.get('state') ?? '', flow: flow ?? '' };
}

describe('sign in with Roblox', () => {
  it('lists only Roblox, never Google', async () => {
    const response = await t.http.inject({ method: 'GET', url: '/v1/auth/providers' });
    expect(response.json()).toEqual({ providers: ['roblox'] });
  });

  it('asks a new Roblox user for an email, then signs them in', async () => {
    const { state, flow } = await startFlow();
    const code = randomUUID();
    roblox.profiles.set(code, {
      subject: String(Date.now()),
      email: null,
      emailVerified: false,
      name: 'Builder',
      label: 'builder',
    });
    const callback = await t.http.inject({
      method: 'GET',
      url: `/v1/auth/oauth/roblox/callback?code=${code}&state=${state}`,
      headers: { cookie: flow },
    });
    expect(callback.statusCode).toBe(302);
    expect(callback.headers.location).toBe(`${WEB_ORIGIN}/signup/finish?next=%2Fapp%2Ftasks`);
    const ticket = cookieValue(callback.headers['set-cookie'], '__Secure-lf_signup') ?? '';

    const pending = await t.http.inject({
      method: 'GET',
      url: '/v1/auth/oauth/pending',
      headers: { cookie: ticket },
    });
    expect(pending.json()).toEqual({ provider: 'roblox', suggestedName: 'builder' });

    const finish = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/oauth/finish',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json', cookie: ticket },
      payload: { email: `r-${randomUUID()}@example.com`, displayName: 'Builder' },
    });
    expect(finish.statusCode).toBe(201);
    expect(cookieValue(finish.headers['set-cookie'], '__Host-lf_session')).toBeDefined();
  });

  it('sends a callback without the browser cookie back to login with an error', async () => {
    const { state } = await startFlow();
    const callback = await t.http.inject({
      method: 'GET',
      url: `/v1/auth/oauth/roblox/callback?code=x&state=${state}`,
    });
    expect(callback.headers.location).toBe(`${WEB_ORIGIN}/login?error=oauth_failed`);
  });

  it('will not open a redirect to another site', async () => {
    const { state, flow } = await startFlow('//evil.example/x');
    const code = randomUUID();
    roblox.profiles.set(code, {
      subject: String(Date.now() + 1),
      email: null,
      emailVerified: false,
      name: null,
      label: null,
    });
    const callback = await t.http.inject({
      method: 'GET',
      url: `/v1/auth/oauth/roblox/callback?code=${code}&state=${state}`,
      headers: { cookie: flow },
    });
    expect(String(callback.headers.location).startsWith(`${WEB_ORIGIN}/`)).toBe(true);
    expect(callback.headers.location).not.toContain('evil.example');
  });
});

describe('invite-only social signup', () => {
  it.each([roblox])(
    'enforces the invite gate for $id and permits returning users',
    async (provider) => {
      await t.db.featureFlag.update({ where: { key: 'invite_only' }, data: { enabled: true } });
      try {
        const email = `invite-${randomUUID()}@example.com`;
        const profile = {
          subject: randomUUID(),
          email: provider.id === 'google' ? email : null,
          emailVerified: provider.id === 'google',
          name: 'Tester',
          label: 'tester',
        };
        const begin = async () => {
          const start = await t.http.inject({
            method: 'GET',
            url: `/v1/auth/oauth/${provider.id}/start`,
          });
          const state = new URL(String(start.headers.location)).searchParams.get('state');
          const code = randomUUID();
          provider.profiles.set(code, profile);
          return t.http.inject({
            method: 'GET',
            url: `/v1/auth/oauth/${provider.id}/callback?code=${code}&state=${state}`,
            headers: {
              cookie: cookieValue(start.headers['set-cookie'], '__Secure-lf_oauth') ?? '',
            },
          });
        };
        const callback = await begin();
        expect(callback.statusCode).toBe(302);
        expect(String(callback.headers.location)).toContain('/signup/finish');
        expect(await t.db.user.findUnique({ where: { email } })).toBeNull();
        const ticket = cookieValue(callback.headers['set-cookie'], '__Secure-lf_signup') ?? '';
        const finish = (accessCode?: string) =>
          t.http.inject({
            method: 'POST',
            url: '/v1/auth/oauth/finish',
            headers: { origin: WEB_ORIGIN, 'content-type': 'application/json', cookie: ticket },
            payload: { email, displayName: 'Tester', ...(accessCode ? { accessCode } : {}) },
          });
        expect((await finish()).statusCode).toBe(403);
        expect((await finish('INV-INVALID')).statusCode).toBe(400);
        expect(await t.db.user.findUnique({ where: { email } })).toBeNull();
        const code = `INV-${randomUUID()}`;
        const id = randomUUID();
        await t.db.accessInvite.create({
          data: {
            id,
            codeHash: hashBetaCode(code),
            prefix: code.slice(0, 8),
            label: 'OAuth tester',
            maxUses: 1,
            createdById: randomUUID(),
          },
        });
        const created = await finish(code);
        expect(created.statusCode, created.body).toBe(201);
        expect(cookieValue(created.headers['set-cookie'], '__Host-lf_session')).toBeDefined();
        expect((await t.db.accessInvite.findUniqueOrThrow({ where: { id } })).uses).toBe(1);
        const returning = await begin();
        expect(String(returning.headers.location)).toContain('/app');
        expect(cookieValue(returning.headers['set-cookie'], '__Host-lf_session')).toBeDefined();
      } finally {
        await t.db.featureFlag.update({ where: { key: 'invite_only' }, data: { enabled: false } });
      }
    },
  );
});

describe('custom and legacy web hosts', () => {
  it.each(['https://shiplua.com', 'https://luaflow-web.onrender.com'])(
    'keeps OAuth cookie and redirects on %s',
    async (origin) => {
      const app = await startTestApp(
        {
          WEB_ORIGINS: 'https://shiplua.com,https://luaflow-web.onrender.com',
          APP_URL: 'https://shiplua.com',
          API_PUBLIC_URL: 'https://shiplua.com',
        },
        { signInProviders: [roblox] },
      );
      try {
        const start = await app.http.inject({
          method: 'GET',
          url: '/v1/auth/oauth/roblox/start',
          headers: { 'x-shiplua-origin': origin },
        });
        const flow = cookieValue(start.headers['set-cookie'], '__Secure-lf_oauth') ?? '';
        expect(String(start.headers['set-cookie'])).not.toContain('Domain=');
        const location = new URL(String(start.headers.location));
        const decoded = JSON.parse(
          Buffer.from(decodeURIComponent(flow.split('=')[1] ?? ''), 'base64url').toString(),
        ) as { r: string };
        expect(decoded.r).toBe(`${origin}/v1/auth/oauth/roblox/callback`);
        const callback = await app.http.inject({
          method: 'GET',
          url: `/v1/auth/oauth/roblox/callback?state=${location.searchParams.get('state')}&error=access_denied`,
          headers: { cookie: flow, 'x-shiplua-origin': origin },
        });
        expect(callback.headers.location).toBe(`${origin}/login?error=oauth_cancelled`);
        const cors = await app.http.inject({
          method: 'OPTIONS',
          url: '/v1/auth/signup',
          headers: { origin, 'access-control-request-method': 'POST' },
        });
        expect(cors.headers['access-control-allow-origin']).toBe(origin);
      } finally {
        await app.close();
      }
    },
  );
});

describe('Google sign-in is removed', () => {
  it('sends the start route back to login with a plain message', async () => {
    const start = await t.http.inject({ method: 'GET', url: '/v1/auth/oauth/google/start' });
    expect(start.statusCode).toBe(302);
    expect(start.headers.location).toBe(`${WEB_ORIGIN}/login?error=google_removed`);
    expect(cookieValue(start.headers['set-cookie'], '__Secure-lf_oauth')).toBeUndefined();
  });

  it('refuses a Google callback without signing anyone in', async () => {
    const code = randomUUID();
    google.profiles.set(code, {
      subject: randomUUID(),
      email: `g-${randomUUID()}@example.com`,
      emailVerified: true,
      name: 'Google User',
      label: null,
    });
    const callback = await t.http.inject({
      method: 'GET',
      url: `/v1/auth/oauth/google/callback?code=${code}&state=anything`,
    });
    expect(callback.statusCode).toBe(302);
    expect(callback.headers.location).toBe(`${WEB_ORIGIN}/login?error=google_removed`);
    expect(cookieValue(callback.headers['set-cookie'], '__Host-lf_session')).toBeUndefined();
  });

  it('will not link Google to an account and does not offer it in settings', async () => {
    const client = await signup(t);
    const link = await call(t, client, 'POST', '/v1/auth/oauth/google/link', {});
    expect(link.statusCode).toBe(404);
    const methods = await call(t, client, 'GET', '/v1/auth/methods');
    expect(methods.json<{ available: string[] }>().available).not.toContain('google');
  });
});
