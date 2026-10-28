import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PASSWORD,
  call,
  createOrg,
  signup,
  startTestApp,
  uniqueEmail,
  type Client,
  type TestApp,
} from './helpers.js';

const ADMIN_EMAIL = `erasure-admin-${randomUUID()}@example.com`;

let t: TestApp;
let admin: Client;

beforeAll(async () => {
  t = await startTestApp({ PLATFORM_ADMIN_EMAILS: ADMIN_EMAIL });
  admin = await signup(t, ADMIN_EMAIL);
  await t.db.user.update({ where: { id: admin.userId }, data: { emailVerifiedAt: new Date() } });
  await t.db.session.updateMany({
    where: { userId: admin.userId, revokedAt: null },
    data: { mfaVerifiedAt: new Date() },
  });
});

afterAll(async () => {
  await t.close();
});

interface Inbox {
  items: { key: string; kind: string; title: string; preview: string; body: string[] }[];
}

describe('account deletion, bans, and inbox notices', () => {
  it('refuses deletion for the only owner of a shared studio, then deletes a member', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const member = await signup(t);
    await t.db.membership.create({
      data: { id: randomUUID(), orgId, userId: member.userId, role: 'DEVELOPER' },
    });
    const org = await t.db.organization.findUniqueOrThrow({ where: { id: orgId } });

    const blocked = await call(t, owner, 'POST', '/v1/auth/account/deletion', {
      confirmEmail: owner.email,
      password: PASSWORD,
    });
    expect(blocked.statusCode, blocked.body).toBe(409);
    expect(blocked.json<{ error: { message: string } }>().error.message).toContain(org.name);

    const stranger = await signup(t);
    const hidden = await call(t, stranger, 'POST', `/v1/admin/users/${member.userId}/deletion`, {
      reason: 'Should be hidden',
    });
    expect(hidden.statusCode).toBe(404);

    const adminBlocked = await call(t, admin, 'POST', `/v1/admin/users/${owner.userId}/deletion`, {
      reason: 'Requested by the person',
    });
    expect(adminBlocked.statusCode).toBe(409);

    const wrongPassword = await call(t, member, 'POST', '/v1/auth/account/deletion', {
      confirmEmail: member.email,
      password: 'not the password at all',
    });
    expect(wrongPassword.statusCode).toBe(401);
    expect(await t.db.user.findUnique({ where: { id: member.userId } })).toMatchObject({
      deletedAt: null,
    });

    const deleted = await call(t, member, 'POST', '/v1/auth/account/deletion', {
      confirmEmail: member.email,
      password: PASSWORD,
    });
    expect(deleted.statusCode, deleted.body).toBe(204);
    const gone = await t.db.user.findUniqueOrThrow({ where: { id: member.userId } });
    expect(gone.deletedAt).not.toBeNull();
    expect(gone.email).not.toBe(member.email);
    expect(gone.displayName).toBe('Deleted user');
    expect(await t.db.membership.count({ where: { userId: member.userId } })).toBe(0);
    expect(await t.db.organization.findUnique({ where: { id: orgId } })).toMatchObject({
      deletedAt: null,
      name: org.name,
    });
    expect(await call(t, member, 'GET', '/v1/auth/me')).toMatchObject({ statusCode: 401 });
    const audit = await t.db.auditLog.findFirst({
      where: { targetId: member.userId, action: 'auth.account_deleted' },
    });
    expect(audit?.actorUserId).toBe(member.userId);
  });

  it('requires a recent sign-in when the account has no password', async () => {
    const social = await signup(t);
    await t.db.passwordCredential.delete({ where: { userId: social.userId } });
    await t.db.session.updateMany({
      where: { userId: social.userId },
      data: { createdAt: new Date(Date.now() - 60 * 60 * 1000) },
    });
    const stale = await call(t, social, 'POST', '/v1/auth/account/deletion', {
      confirmEmail: social.email,
    });
    expect(stale.statusCode).toBe(409);
    await t.db.session.updateMany({
      where: { userId: social.userId },
      data: { createdAt: new Date() },
    });
    const fresh = await call(t, social, 'POST', '/v1/auth/account/deletion', {
      confirmEmail: social.email,
    });
    expect(fresh.statusCode, fresh.body).toBe(204);
  });

  it('bans sign-in, kicks sessions, and writes gifts and messages into the inbox', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const org = await t.db.organization.findUniqueOrThrow({ where: { id: orgId } });

    const outsider = await signup(t);
    expect((await call(t, outsider, 'GET', `/v1/admin/users/${owner.userId}`)).statusCode).toBe(
      404,
    );

    const granted = await call(t, admin, 'POST', `/v1/admin/studios/${orgId}/credits`, {
      amount: 25,
      reason: 'Thanks for the beta',
      confirmSlug: org.slug,
    });
    expect(granted.statusCode, granted.body).toBe(204);
    const reset = await call(t, admin, 'POST', `/v1/admin/studios/${orgId}/plan/reset`, {
      reason: 'Back to the free plan',
      confirmSlug: org.slug,
    });
    expect(reset.statusCode, reset.body).toBe(201);
    expect(reset.json()).toEqual({ stripeLeftInPlace: false });
    const gifted = (await call(t, owner, 'GET', '/v1/inbox')).json<Inbox>();
    expect(gifted.items.some((item) => item.kind === 'GIFT' && item.preview.includes('25'))).toBe(
      true,
    );

    const message = await call(t, admin, 'POST', `/v1/admin/users/${owner.userId}/message`, {
      title: 'About your studio',
      body: 'We added credits. Reply if the amount looks wrong.',
      reason: 'Follow up on the grant',
    });
    expect(message.statusCode, message.body).toBe(204);
    const mailed = (await call(t, owner, 'GET', '/v1/inbox')).json<Inbox>();
    expect(
      mailed.items.some((item) => item.kind === 'ADMIN' && item.title === 'About your studio'),
    ).toBe(true);

    const report = await call(t, owner, 'POST', '/v1/reports', {
      kind: 'FEEDBACK',
      title: 'Credits took a moment',
      details: 'The balance showed up after a refresh, which was confusing.',
    });
    expect(report.statusCode, report.body).toBe(201);
    const reportId = report.json<{ id: string }>().id;
    const reply = await call(t, admin, 'PATCH', `/v1/trust-admin/reports/${reportId}`, {
      reply: 'That refresh is expected. The grant is in your inbox too.',
    });
    expect(reply.statusCode, reply.body).toBe(200);
    const replied = (await call(t, owner, 'GET', '/v1/inbox')).json<Inbox>();
    const update = replied.items.find((item) => item.kind === 'REPORT');
    expect(update?.body.join('\n')).toContain('That refresh is expected');

    const kicked = await call(t, admin, 'POST', `/v1/admin/users/${owner.userId}/kick`, {
      reason: 'Signed-in on a shared computer',
    });
    expect(kicked.statusCode).toBe(204);
    expect((await call(t, owner, 'GET', '/v1/auth/me')).statusCode).toBe(401);
    const relog = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
      payload: { email: owner.email, password: PASSWORD },
    });
    expect(relog.statusCode, relog.body).toBe(200);

    const banned = await call(t, admin, 'POST', `/v1/admin/users/${owner.userId}/ban`, {
      kind: 'account',
      reason: 'Repeated abuse of the grant form',
    });
    expect(banned.statusCode, banned.body).toBe(201);
    const lockedOut = await call(t, null, 'POST', '/v1/auth/login', {
      email: owner.email,
      password: PASSWORD,
    });
    expect(lockedOut.statusCode).toBe(401);

    const self = await call(t, admin, 'POST', `/v1/admin/users/${admin.userId}/ban`, {
      kind: 'account',
      reason: 'Should never apply to staff',
    });
    expect(self.statusCode).toBe(403);
  });

  it('bans a browser cookie without treating it as a hardware id', async () => {
    const device = `device-${randomUUID()}-token-value-32b`;
    const email = uniqueEmail();
    const first = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
        cookie: `__Host-lf_device=${device}`,
      },
      payload: { email, password: PASSWORD, displayName: 'Device User' },
    });
    expect(first.statusCode).toBe(201);
    const userId = first.json<{ user: { id: string } }>().user.id;
    const session = await t.db.session.findFirstOrThrow({ where: { userId, revokedAt: null } });
    expect(session.deviceHash).toHaveLength(64);

    const banned = await call(t, admin, 'POST', `/v1/admin/users/${userId}/ban`, {
      kind: 'fingerprint',
      reason: 'Cookie seen on the abused account',
    });
    expect(banned.statusCode, banned.body).toBe(201);

    const sameBrowser = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
        cookie: `__Host-lf_device=${device}`,
      },
      payload: { email, password: PASSWORD },
    });
    expect(sameBrowser.statusCode).toBe(401);
    expect(sameBrowser.json<{ error: { message: string } }>().error.message).toContain('browser');

    const cleared = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
      payload: { email, password: PASSWORD },
    });
    // A new cookie is minted for this request, so the old browser ban does not match.
    expect(cleared.statusCode, cleared.body).toBe(200);
  });
});
