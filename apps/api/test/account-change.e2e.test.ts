import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  lastMailToken,
  PASSWORD,
  sessionCookieFrom,
  signup,
  startTestApp,
  uniqueEmail,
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

async function waitForMail(to: string, kind: Parameters<TestApp['mailer']['last']>[1]) {
  for (let i = 0; i < 100 && !t.mailer.last(to, kind); i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function post(url: string, payload: unknown) {
  return t.http.inject({
    method: 'POST',
    url,
    headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
    payload: payload as Record<string, unknown>,
  });
}

async function login(email: string, password: string): Promise<Client> {
  const response = await post('/v1/auth/login', { email, password });
  expect(response.statusCode).toBe(200);
  const body = response.json<{ user: { id: string }; csrfToken: string }>();
  return {
    cookie: sessionCookieFrom(response),
    csrfToken: body.csrfToken,
    userId: body.user.id,
    email,
  };
}

async function auditActions(userId: string): Promise<string[]> {
  const rows = await t.db.auditLog.findMany({
    where: { targetId: userId, action: { startsWith: 'auth.' } },
    select: { action: true },
  });
  return rows.map((r) => r.action);
}

describe('changing password and email while signed in', () => {
  it('changes the password, keeps this session, ends the others and tells the owner', async () => {
    const user = await signup(t);
    const other = await login(user.email, PASSWORD);
    const newPassword = 'a different long passphrase';

    const wrong = await call(t, user, 'POST', '/v1/auth/password/change', {
      currentPassword: 'not the password',
      newPassword,
    });
    expect(wrong.statusCode).toBe(400);

    const weak = await call(t, user, 'POST', '/v1/auth/password/change', {
      currentPassword: PASSWORD,
      newPassword: 'short',
    });
    expect(weak.statusCode).toBe(400);

    const ok = await call(t, user, 'POST', '/v1/auth/password/change', {
      currentPassword: PASSWORD,
      newPassword,
    });
    expect(ok.statusCode).toBe(204);
    expect((await call(t, user, 'GET', '/v1/auth/me')).statusCode).toBe(200);
    expect((await call(t, other, 'GET', '/v1/auth/me')).statusCode).toBe(401);
    expect(
      (await post('/v1/auth/login', { email: user.email, password: PASSWORD })).statusCode,
    ).toBe(401);
    await login(user.email, newPassword);

    await waitForMail(user.email, 'account_change');
    expect(t.mailer.last(user.email, 'account_change')?.subject).toMatch(/password was changed/);
    expect(await auditActions(user.userId)).toContain('auth.password.changed');
  });

  it('needs a signed-in session and the CSRF token', async () => {
    const anonymous = await post('/v1/auth/password/change', {
      currentPassword: PASSWORD,
      newPassword: 'whatever long passphrase',
    });
    expect(anonymous.statusCode).toBe(401);
    const user = await signup(t);
    const noCsrf = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/email/change',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json', cookie: user.cookie },
      payload: { newEmail: uniqueEmail(), password: PASSWORD },
    });
    expect(noCsrf.statusCode).toBe(403);
  });

  it('moves the account only after the new address confirms, then tells the old one', async () => {
    const user = await signup(t);
    const newEmail = uniqueEmail();

    const wrong = await call(t, user, 'POST', '/v1/auth/email/change', {
      newEmail,
      password: 'not the password',
    });
    expect(wrong.statusCode).toBe(400);
    const missing = await call(t, user, 'POST', '/v1/auth/email/change', { newEmail });
    expect(missing.statusCode).toBe(400);

    const asked = await call(t, user, 'POST', '/v1/auth/email/change', {
      newEmail: newEmail.toUpperCase(),
      password: PASSWORD,
    });
    expect(asked.statusCode).toBe(202);
    expect(asked.json<{ validForSeconds: number }>().validForSeconds).toBe(3600);

    // Nothing changes until the link is opened.
    const before = await call(t, user, 'GET', '/v1/auth/me');
    expect(before.json<{ user: { email: string } }>().user.email).toBe(user.email);

    await waitForMail(newEmail, 'email_change');
    expect(t.mailer.last(newEmail, 'email_change')?.text).toContain(
      `${WEB_ORIGIN}/confirm-email-change#token=`,
    );
    const token = lastMailToken(t, 'email_change', newEmail);

    const confirmed = await post('/v1/auth/email/change/confirm', { token });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json<{ email: string }>().email).toBe(newEmail);
    expect((await post('/v1/auth/email/change/confirm', { token })).statusCode).toBe(400);

    const after = await call(t, user, 'GET', '/v1/auth/me');
    const me = after.json<{ user: { email: string; emailVerified: boolean } }>().user;
    expect(me).toMatchObject({ email: newEmail, emailVerified: true });
    await login(newEmail, PASSWORD);
    expect(
      (await post('/v1/auth/login', { email: user.email, password: PASSWORD })).statusCode,
    ).toBe(401);

    await waitForMail(user.email, 'account_change');
    expect(t.mailer.last(user.email, 'account_change')?.text).toContain(newEmail);
    const actions = await auditActions(user.userId);
    expect(actions).toEqual(
      expect.arrayContaining(['auth.email.change_requested', 'auth.email.changed']),
    );
  });

  it('answers the same for a taken address and sends it nothing', async () => {
    const taken = await signup(t);
    const user = await signup(t);
    const response = await call(t, user, 'POST', '/v1/auth/email/change', {
      newEmail: taken.email,
      password: PASSWORD,
    });
    expect(response.statusCode).toBe(202);
    // The rate limit applies the same way, so a 429 cannot tell the two apart either.
    const again = await call(t, user, 'POST', '/v1/auth/email/change', {
      newEmail: uniqueEmail(),
      password: PASSWORD,
    });
    expect(again.statusCode).toBe(429);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(t.mailer.last(taken.email, 'email_change')).toBeUndefined();
  });

  it('only the newest link works, and links are rate limited per account', async () => {
    const user = await signup(t);
    const first = uniqueEmail();
    expect(
      (
        await call(t, user, 'POST', '/v1/auth/email/change', {
          newEmail: first,
          password: PASSWORD,
        })
      ).statusCode,
    ).toBe(202);
    const again = await call(t, user, 'POST', '/v1/auth/email/change', {
      newEmail: uniqueEmail(),
      password: PASSWORD,
    });
    expect(again.statusCode).toBe(429);

    // Pretend the first link is older than the interval, then ask for a second one.
    await t.db.userToken.updateMany({
      where: { userId: user.userId, purpose: 'EMAIL_CHANGE' },
      data: { createdAt: new Date(Date.now() - 5 * 60_000) },
    });
    const second = uniqueEmail();
    expect(
      (
        await call(t, user, 'POST', '/v1/auth/email/change', {
          newEmail: second,
          password: PASSWORD,
        })
      ).statusCode,
    ).toBe(202);
    await waitForMail(first, 'email_change');
    await waitForMail(second, 'email_change');
    const oldToken = lastMailToken(t, 'email_change', first);
    expect((await post('/v1/auth/email/change/confirm', { token: oldToken })).statusCode).toBe(400);
    const newToken = lastMailToken(t, 'email_change', second);
    expect((await post('/v1/auth/email/change/confirm', { token: newToken })).statusCode).toBe(200);
  });

  it('counts wrong current passwords toward the sign-in lockout', async () => {
    const user = await signup(t);
    for (let i = 0; i < 4; i++) {
      const wrong = await call(t, user, 'POST', '/v1/auth/password/change', {
        currentPassword: `wrong ${i}`,
        newPassword: 'a brand new passphrase',
      });
      expect(wrong.statusCode).toBe(400);
    }
    const fifth = await call(t, user, 'POST', '/v1/auth/email/change', {
      newEmail: uniqueEmail(),
      password: 'wrong again',
    });
    expect(fifth.statusCode).toBe(429);
    // Locked now, even with the right password, here and at sign-in.
    const right = await call(t, user, 'POST', '/v1/auth/password/change', {
      currentPassword: PASSWORD,
      newPassword: 'a brand new passphrase',
    });
    expect(right.statusCode).toBe(429);
    expect(
      (await post('/v1/auth/login', { email: user.email, password: PASSWORD })).statusCode,
    ).toBe(401);
    expect(await auditActions(user.userId)).toContain('auth.login.locked');
  });

  it('asks an account without a password to sign in again before moving its email', async () => {
    const user = await signup(t);
    await t.db.passwordCredential.delete({ where: { userId: user.userId } });
    const fresh = await call(t, user, 'POST', '/v1/auth/email/change', { newEmail: uniqueEmail() });
    expect(fresh.statusCode).toBe(202);

    await t.db.userToken.updateMany({
      where: { userId: user.userId, purpose: 'EMAIL_CHANGE' },
      data: { createdAt: new Date(Date.now() - 5 * 60_000) },
    });
    await t.db.session.updateMany({
      where: { userId: user.userId },
      data: { createdAt: new Date(Date.now() - 20 * 60_000) },
    });
    const stale = await call(t, user, 'POST', '/v1/auth/email/change', { newEmail: uniqueEmail() });
    expect(stale.statusCode).toBe(403);
    expect(stale.json<{ error: { message: string } }>().error.message).toMatch(/sign in again/);
  });

  it('tells the current address at request time, and a password change or reset cancels the link', async () => {
    const user = await signup(t);
    const newEmail = uniqueEmail();
    await call(t, user, 'POST', '/v1/auth/email/change', { newEmail, password: PASSWORD });
    await waitForMail(user.email, 'account_change');
    expect(t.mailer.last(user.email, 'account_change')?.subject).toMatch(/asked to change/);
    await waitForMail(newEmail, 'email_change');
    const token = lastMailToken(t, 'email_change', newEmail);

    const changed = await call(t, user, 'POST', '/v1/auth/password/change', {
      currentPassword: PASSWORD,
      newPassword: 'owner took it back',
    });
    expect(changed.statusCode).toBe(204);
    expect((await post('/v1/auth/email/change/confirm', { token })).statusCode).toBe(400);

    // The same through a password reset from the sign-in page.
    const other = await signup(t);
    const otherNew = uniqueEmail();
    await call(t, other, 'POST', '/v1/auth/email/change', {
      newEmail: otherNew,
      password: PASSWORD,
    });
    await waitForMail(otherNew, 'email_change');
    const otherToken = lastMailToken(t, 'email_change', otherNew);
    await post('/v1/auth/password/forgot', { email: other.email });
    await waitForMail(other.email, 'password_reset');
    const reset = lastMailToken(t, 'password_reset', other.email);
    expect(
      (await post('/v1/auth/password/reset', { token: reset, password: 'owner reset it now' }))
        .statusCode,
    ).toBe(204);
    expect((await post('/v1/auth/email/change/confirm', { token: otherToken })).statusCode).toBe(
      400,
    );
  });
});
