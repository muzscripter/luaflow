import type { HumanCheck } from '@luaflow/identity';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  PASSWORD,
  signup,
  startTestApp,
  uniqueEmail,
  WEB_ORIGIN,
  type TestApp,
} from './helpers.js';

/** Stands in for Cloudflare: only the token "human-ok" passes. */
class FakeHumanCheck implements HumanCheck {
  calls = 0;
  verify(token: string): Promise<boolean> {
    this.calls += 1;
    return Promise.resolve(token === 'human-ok');
  }
}

const DEVICE_COOKIE = '__Host-lf_device';

function login(
  t: TestApp,
  payload: Record<string, unknown>,
  device?: string,
): Promise<LightMyRequestResponse> {
  return t.http.inject({
    method: 'POST',
    url: '/v1/auth/login',
    headers: {
      origin: WEB_ORIGIN,
      'content-type': 'application/json',
      ...(device ? { cookie: `${DEVICE_COOKIE}=${device}` } : {}),
    },
    payload,
  });
}

function deviceFrom(response: LightMyRequestResponse): string | undefined {
  return response.cookies.find((cookie) => cookie.name === DEVICE_COOKIE)?.value;
}

async function failTimes(t: TestApp, email: string, times: number) {
  for (let i = 0; i < times; i++) {
    const response = await login(t, { email, password: 'definitely the wrong one' });
    expect(response.statusCode).toBe(401);
  }
}

describe('login gate with a human check', () => {
  let t: TestApp;
  const human = new FakeHumanCheck();
  beforeAll(async () => {
    // A huge global threshold keeps other suites' failures from switching the gate on here.
    t = await startTestApp(
      { LOGIN_CHALLENGE_GLOBAL_FAILURES: '1000000', LOGIN_CHALLENGE_EMAIL_FAILURES: '3' },
      { humanCheck: human },
    );
  });
  afterAll(async () => {
    await t.close();
  });

  it('asks for a human check after 3 failures, before the password is checked', async () => {
    const user = await signup(t);
    await failTimes(t, user.email, 3);

    const blocked = await login(t, { email: user.email, password: 'another wrong password' });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json<{ error: { code: string } }>().error.code).toBe('challenge_required');
    // No hash ran: the wrong password above did not count against the account.
    const row = await t.db.user.findUniqueOrThrow({ where: { id: user.userId } });
    expect(row.failedLoginCount).toBe(3);

    const badToken = await login(t, {
      email: user.email,
      password: PASSWORD,
      humanCheckToken: 'bot',
    });
    expect(badToken.statusCode).toBe(403);

    const passed = await login(t, {
      email: user.email,
      password: PASSWORD,
      humanCheckToken: 'human-ok',
    });
    expect(passed.statusCode).toBe(200);
    expect(deviceFrom(passed)).toBeTruthy();

    const audits = await t.db.auditLog.count({
      where: { action: 'auth.login.challenged', createdAt: { gte: row.createdAt } },
    });
    expect(audits).toBeGreaterThanOrEqual(2);
  });

  it('answers the same for an email with no account', async () => {
    const email = uniqueEmail();
    await failTimes(t, email, 3);
    const blocked = await login(t, { email, password: PASSWORD });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json<{ error: { code: string } }>().error.code).toBe('challenge_required');
  });

  it('lets a trusted browser skip the check, until the password changes', async () => {
    const user = await signup(t);
    const first = await login(t, { email: user.email, password: PASSWORD });
    expect(first.statusCode).toBe(200);
    const device = deviceFrom(first);
    expect(device).toBeTruthy();

    // Someone else hammers the account from browsers it has never used.
    await failTimes(t, user.email, 3);
    const stranger = await login(t, { email: user.email, password: PASSWORD });
    expect(stranger.statusCode).toBe(403);

    const owner = await login(t, { email: user.email, password: PASSWORD }, device);
    expect(owner.statusCode).toBe(200);
    // Already trusted: no new cookie.
    expect(deviceFrom(owner)).toBeUndefined();

    const changed = await call(t, user, 'POST', '/v1/auth/password/change', {
      currentPassword: PASSWORD,
      newPassword: 'a different long passphrase',
    });
    expect(changed.statusCode).toBe(204);
    await failTimes(t, user.email, 3);
    const afterChange = await login(
      t,
      { email: user.email, password: 'a different long passphrase' },
      device,
    );
    expect(afterChange.statusCode).toBe(403);
  });

  it('rejects junk before any work', async () => {
    const before = human.calls;
    const junk = await login(t, { email: 'not-an-email', password: 'x', extra: true });
    expect(junk.statusCode).toBe(400);
    expect(human.calls).toBe(before);
  });

  it('publishes no site key without Turnstile keys', async () => {
    const response = await t.http.inject({ method: 'GET', url: '/v1/auth/login/challenge' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ siteKey: null });
  });
});

describe('login gate when many sign-ins fail at once', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp(
      { LOGIN_CHALLENGE_GLOBAL_FAILURES: '1', LOGIN_CHALLENGE_EMAIL_FAILURES: '100' },
      { humanCheck: new FakeHumanCheck() },
    );
  });
  afterAll(async () => {
    await t.close();
  });

  it('asks every untrusted browser for the check', async () => {
    const user = await signup(t);
    // One failure anywhere is enough here (earlier suites may already have counted some).
    const failed = await login(t, { email: uniqueEmail(), password: 'definitely the wrong one' });
    expect([401, 403]).toContain(failed.statusCode);
    const blocked = await login(t, { email: user.email, password: PASSWORD });
    expect(blocked.statusCode).toBe(403);
    const passed = await login(t, {
      email: user.email,
      password: PASSWORD,
      humanCheckToken: 'human-ok',
    });
    expect(passed.statusCode).toBe(200);
  });
});

describe('login gate without Turnstile keys', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp({ LOGIN_CHALLENGE_EMAIL_FAILURES: '3' }, { humanCheck: null });
  });
  afterAll(async () => {
    await t.close();
  });

  it('falls back to rate limits and never blocks a right password', async () => {
    const user = await signup(t);
    await failTimes(t, user.email, 3);
    const response = await login(t, { email: user.email, password: PASSWORD });
    expect(response.statusCode).toBe(200);
  });
});

// Last: it narrows the process-wide Argon2 limits.
describe('Argon2 concurrency cap', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp(
      { PASSWORD_HASH_CONCURRENCY: '1', PASSWORD_HASH_QUEUE: '0' },
      { humanCheck: null },
    );
  });
  afterAll(async () => {
    await t.close();
  });

  it('answers 429 at once when every slot is busy', async () => {
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => login(t, { email: uniqueEmail(), password: PASSWORD })),
    );
    const busy = responses.filter((response) => response.statusCode === 429);
    expect(busy.length).toBeGreaterThan(0);
    expect(busy[0]?.json<{ error: { code: string } }>().error.code).toBe('rate_limited');
    // The rest are the usual wrong-credentials answer.
    expect(responses.every((r) => r.statusCode === 401 || r.statusCode === 429)).toBe(true);
  });
});
