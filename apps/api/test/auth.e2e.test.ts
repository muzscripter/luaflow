import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PASSWORD,
  WEB_ORIGIN,
  call,
  sessionCookieFrom,
  signup,
  startTestApp,
  uniqueEmail,
  type TestApp,
} from './helpers.js';

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});

afterAll(async () => {
  await t.close();
});

describe('signup and login', () => {
  it('sets a hardened session cookie and returns a CSRF token', async () => {
    const response = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: { email: uniqueEmail(), password: PASSWORD, displayName: 'New User' },
    });
    expect(response.statusCode).toBe(201);
    const setCookie = String(response.headers['set-cookie']);
    expect(setCookie).toMatch(/^__Host-lf_session=/);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/Secure/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).not.toMatch(/Domain=/i);
    const body = response.json<{ csrfToken: string; user: Record<string, unknown> }>();
    expect(body.csrfToken.length).toBeGreaterThan(20);
    expect(body.user).not.toHaveProperty('password');
    expect(JSON.stringify(body)).not.toContain('argon2');
  });

  it('rejects unknown fields and invalid input with validation details', async () => {
    const response = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: { email: 'not-an-email', password: PASSWORD, displayName: 'X', isAdmin: true },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: 'validation_failed' } });
  });

  it('returns the same 401 for unknown email and wrong password', async () => {
    const client = await signup(t);
    const wrong = await call(t, null, 'POST', '/v1/auth/login', {
      email: client.email,
      password: 'wrong password here',
    });
    const unknown = await call(t, null, 'POST', '/v1/auth/login', {
      email: uniqueEmail(),
      password: PASSWORD,
    });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json<{ error: { message: string } }>().error.message).toBe(
      unknown.json<{ error: { message: string } }>().error.message,
    );
  });

  it('logs in, reads /me, and logs out (revoking the session)', async () => {
    const created = await signup(t);
    const login = await call(t, null, 'POST', '/v1/auth/login', {
      email: created.email,
      password: PASSWORD,
    });
    expect(login.statusCode).toBe(200);
    const client = {
      ...created,
      cookie: sessionCookieFrom(login),
      csrfToken: login.json<{ csrfToken: string }>().csrfToken,
    };

    const me = await call(t, client, 'GET', '/v1/auth/me');
    expect(me.statusCode).toBe(200);
    expect(me.json<{ user: { email: string } }>().user.email).toBe(created.email);

    const logout = await call(t, client, 'POST', '/v1/auth/logout');
    expect(logout.statusCode).toBe(204);
    expect(String(logout.headers['set-cookie'])).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await call(t, client, 'GET', '/v1/auth/me')).statusCode).toBe(401);
    // The other session from signup is still valid.
    expect((await call(t, created, 'GET', '/v1/auth/me')).statusCode).toBe(200);
  });

  it('lists and revokes sessions', async () => {
    const a = await signup(t);
    const list = await call(t, a, 'GET', '/v1/auth/sessions');
    expect(list.statusCode).toBe(200);
    const items = list.json<{ items: { id: string; current: boolean }[] }>().items;
    expect(items).toHaveLength(1);
    expect(items[0]?.current).toBe(true);
    const revoke = await call(t, a, 'DELETE', `/v1/auth/sessions/${items[0]!.id}`);
    expect(revoke.statusCode).toBe(204);
    expect((await call(t, a, 'GET', '/v1/auth/me')).statusCode).toBe(401);
  });
});

describe('CSRF and origin protection', () => {
  it('rejects unsafe requests without an allowed Origin', async () => {
    const client = await signup(t);
    for (const headers of [
      {},
      { origin: 'https://evil.example' },
      { referer: 'https://evil.example/page' },
    ]) {
      const response = await t.http.inject({
        method: 'POST',
        url: '/v1/auth/logout',
        headers: { ...headers, cookie: client.cookie, 'x-csrf-token': client.csrfToken },
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ error: { code: 'csrf_failed' } });
    }
  });

  it('rejects authenticated unsafe requests without the session CSRF token', async () => {
    const client = await signup(t);
    const other = await signup(t);
    for (const token of [undefined, 'wrong', other.csrfToken]) {
      const response = await t.http.inject({
        method: 'POST',
        url: '/v1/orgs',
        headers: {
          origin: WEB_ORIGIN,
          'content-type': 'application/json',
          cookie: client.cookie,
          ...(token ? { 'x-csrf-token': token } : {}),
        },
        payload: { name: 'X', slug: 'csrf-test-slug' },
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ error: { code: 'csrf_failed' } });
    }
  });

  it('accepts a matching Referer when Origin is absent', async () => {
    const client = await signup(t);
    const response = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: {
        referer: `${WEB_ORIGIN}/settings`,
        cookie: client.cookie,
        'x-csrf-token': client.csrfToken,
      },
    });
    expect(response.statusCode).toBe(204);
  });

  it('refuses non-JSON bodies (form posts and text/plain)', async () => {
    for (const contentType of [
      'application/x-www-form-urlencoded',
      'text/plain',
      'multipart/form-data; boundary=x',
    ]) {
      const response = await t.http.inject({
        method: 'POST',
        url: '/v1/auth/login',
        headers: { origin: WEB_ORIGIN, 'content-type': contentType },
        payload: 'email=a@example.com&password=x',
      });
      expect([400, 415]).toContain(response.statusCode);
    }
  });
});

describe('security headers and CORS', () => {
  it('sets security headers and a request id', async () => {
    const response = await t.http.inject({ method: 'GET', url: '/v1/health/live' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['x-frame-options']).toBeDefined();
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('allows the web origin with credentials and refuses others', async () => {
    const preflight = (origin: string) =>
      t.http.inject({
        method: 'OPTIONS',
        url: '/v1/orgs',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type,x-csrf-token',
        },
      });
    const allowed = await preflight(WEB_ORIGIN);
    expect(allowed.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    const denied = await preflight('https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('ignores client-supplied request ids', async () => {
    const response = await t.http.inject({
      method: 'GET',
      url: '/v1/health/live',
      headers: { 'x-request-id': 'attacker-controlled' },
    });
    expect(response.headers['x-request-id']).not.toBe('attacker-controlled');
  });

  it('returns the public error shape for unknown routes', async () => {
    const client = await signup(t);
    const response = await call(t, client, 'GET', '/v1/does-not-exist');
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: 'not_found' } });
  });

  it('reports readiness', async () => {
    const response = await t.http.inject({ method: 'GET', url: '/v1/health/ready' });
    expect(response.json()).toEqual({ status: 'ok', checks: { db: 'ok' } });
  });
});

describe('logging', () => {
  it('never writes passwords, cookies or CSRF tokens to logs', async () => {
    const client = await signup(t);
    await call(t, null, 'POST', '/v1/auth/login', { email: client.email, password: PASSWORD });
    await call(t, client, 'POST', '/v1/auth/logout');
    const output = t.logs.join('');
    expect(output.length).toBeGreaterThan(0);
    expect(output).not.toContain(PASSWORD);
    expect(output).not.toContain(client.cookie.split('=')[1]!);
    expect(output).not.toContain(client.csrfToken);
  });
});

describe('malformed requests', () => {
  it('answers malformed JSON and oversized bodies in the public error shape', async () => {
    const bad = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: '{"email":',
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ error: { code: 'validation_failed' } });

    const huge = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: JSON.stringify({ email: 'a@example.com', password: 'x'.repeat(2_000_000) }),
    });
    expect(huge.statusCode).toBe(413);
    expect(huge.json()).toMatchObject({ error: { code: 'payload_too_large' } });
  });
});

describe('new sign-in alerts', () => {
  const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0';
  const loginFrom = (email: string, remoteAddress: string) =>
    t.http.inject({
      method: 'POST',
      url: '/v1/auth/login',
      remoteAddress,
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json', 'user-agent': FIREFOX },
      payload: { email, password: PASSWORD },
    });

  it('emails the owner about a new device and network, but not on the first sign-in', async () => {
    const client = await signup(t);
    expect((await loginFrom(client.email, '203.0.113.10')).statusCode).toBe(200);
    expect((await loginFrom(client.email, '203.0.113.11')).statusCode).toBe(200);
    expect(t.mailer.last(client.email, 'new_sign_in')).toBeUndefined();

    expect((await loginFrom(client.email, '198.51.100.30')).statusCode).toBe(200);
    const alert = t.mailer.last(client.email, 'new_sign_in');
    expect(alert?.subject).toBe('New sign-in to your shipLua account');
    expect(alert?.text).toContain('Firefox on Linux');
    expect(alert?.text).not.toContain('198.51.100');
    expect(alert?.text).toContain('/forgot-password');

    const stored = await t.db.signInDevice.findMany({ where: { userId: client.userId } });
    expect(stored).toHaveLength(2);
  });
});
