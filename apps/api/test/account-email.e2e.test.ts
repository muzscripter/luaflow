import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  lastMailToken,
  PASSWORD,
  signup,
  startTestApp,
  WEB_ORIGIN,
  type TestApp,
} from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

// Mail is sent after the response, so wait until it arrives (a fixed sleep was flaky in CI).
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

describe('account emails', () => {
  it('sends a verification link at signup that verifies the account once', async () => {
    const user = await signup(t);
    await waitForMail(user.email, 'email_verification');
    const mail = t.mailer.last(user.email, 'email_verification');
    expect(mail?.text).toContain(`${WEB_ORIGIN}/verify-email#token=`);
    const token = lastMailToken(t, 'email_verification', user.email);

    expect((await post('/v1/auth/email/verify', { token })).statusCode).toBe(204);
    const me = await call(t, user, 'GET', '/v1/auth/me');
    expect(me.json<{ user: { emailVerified: boolean } }>().user.emailVerified).toBe(true);
    const again = await post('/v1/auth/email/verify', { token });
    expect(again.statusCode).toBe(400);
  });

  it('resets a password, ends existing sessions and never reveals whether an email exists', async () => {
    const user = await signup(t);
    const unknown = await post('/v1/auth/password/forgot', { email: 'nobody@example.com' });
    const known = await post('/v1/auth/password/forgot', { email: user.email });
    expect(unknown.statusCode).toBe(202);
    expect(known.statusCode).toBe(202);
    expect(known.body).toBe(unknown.body);
    await waitForMail(user.email, 'password_reset');
    const token = lastMailToken(t, 'password_reset', user.email);

    const reset = await post('/v1/auth/password/reset', {
      token,
      password: 'an entirely new passphrase',
    });
    expect(reset.statusCode).toBe(204);
    expect((await call(t, user, 'GET', '/v1/auth/me')).statusCode).toBe(401);

    const oldLogin = await post('/v1/auth/login', { email: user.email, password: PASSWORD });
    expect(oldLogin.statusCode).toBe(401);
    const newLogin = await post('/v1/auth/login', {
      email: user.email,
      password: 'an entirely new passphrase',
    });
    expect(newLogin.statusCode).toBe(200);
  });

  it('emails invitation links and never returns the token', async () => {
    const owner = await signup(t);
    const org = await call(t, owner, 'POST', '/v1/orgs', {
      name: 'Mail Org',
      slug: `mail-${owner.userId.slice(-8)}`,
    });
    const orgId = org.json<{ org: { id: string } }>().org.id;
    const invited = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: 'invitee@example.com',
      role: 'DEVELOPER',
    });
    expect(invited.statusCode).toBe(201);
    const token = lastMailToken(t, 'invitation', 'invitee@example.com');
    expect(invited.body).not.toContain(token);
    expect(t.mailer.last('invitee@example.com', 'invitation')?.subject).toContain('Mail Org');
  });

  it('keeps tokens out of logs', async () => {
    const user = await signup(t);
    await post('/v1/auth/password/forgot', { email: user.email });
    await waitForMail(user.email, 'password_reset');
    const token = lastMailToken(t, 'password_reset', user.email);
    await post('/v1/auth/password/reset', { token, password: 'short' });
    expect(t.logs.join('\n')).not.toContain(token);
  });
});
