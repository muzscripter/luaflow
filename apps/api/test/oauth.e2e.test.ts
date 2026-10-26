import { randomUUID } from 'node:crypto';
import type { IdentityProviderId } from '@luaflow/contracts';
import type { ExternalProfile, IdentityProviderPort } from '@luaflow/identity';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, WEB_ORIGIN, type TestApp } from './helpers.js';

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
let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { signInProviders: [roblox] });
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
  it('lists only configured providers', async () => {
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
