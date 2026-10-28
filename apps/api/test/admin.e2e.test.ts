import { base32Decode, totpCode, totpStep } from '@luaflow/security';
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

const ADMIN_EMAIL = `admin-${Date.now()}@example.com`;

let t: TestApp;
let adminClient: Client;
beforeAll(async () => {
  t = await startTestApp({ PLATFORM_ADMIN_EMAILS: ADMIN_EMAIL.toUpperCase() });
});
afterAll(async () => {
  await t.db.featureFlag.updateMany({ where: { key: 'hosted_ai' }, data: { enabled: true } });
  await t.db.featureFlag.deleteMany({ where: { key: 'invite_only' } });
  await t.close();
});

async function makeAdmin(): Promise<Client> {
  const admin = await signup(t, ADMIN_EMAIL);
  await t.db.user.update({ where: { id: admin.userId }, data: { emailVerifiedAt: new Date() } });
  return admin;
}

async function passTwoStep(client: Client) {
  await t.db.session.updateMany({
    where: { userId: client.userId, revokedAt: null },
    data: { mfaVerifiedAt: new Date() },
  });
}

describe('platform admin API', () => {
  it('hides itself from everyone else and needs two-step sign-in', async () => {
    const member = await signup(t);
    expect((await call(t, member, 'GET', '/v1/admin/me')).statusCode).toBe(404);
    expect((await call(t, member, 'GET', '/v1/admin/overview')).statusCode).toBe(404);
    expect((await call(t, null, 'GET', '/v1/admin/me')).statusCode).toBe(401);

    const admin = await makeAdmin();
    adminClient = admin;
    const noMfa = await call(t, admin, 'GET', '/v1/admin/me');
    expect(noMfa.statusCode).toBe(403);
    expect(noMfa.json()).toMatchObject({
      error: { code: 'forbidden', message: expect.stringMatching(/two-step/i) },
    });

    // Real enroll (not a DB stamp): confirm marks this session MFA-verified for admin.
    const setup = await call(t, admin, 'POST', '/v1/auth/mfa/setup');
    expect(setup.statusCode).toBe(201);
    const key = base32Decode(setup.json<{ secret: string }>().secret);
    const confirm = await call(t, admin, 'POST', '/v1/auth/mfa/confirm', {
      code: totpCode(key, totpStep(new Date())),
    });
    expect(confirm.statusCode, confirm.body).toBe(200);
    expect((await call(t, admin, 'GET', '/v1/auth/mfa')).json()).toMatchObject({
      enabled: true,
      pendingSetup: false,
    });
    const me = await call(t, admin, 'GET', '/v1/admin/me');
    expect(me.statusCode, me.body).toBe(200);
    expect(me.json()).toEqual({ email: ADMIN_EMAIL });

    // Non-admin with MFA still gets 404 (not a signal that the area exists).
    const other = await signup(t, uniqueEmail());
    await t.db.user.update({
      where: { id: other.userId },
      data: { emailVerifiedAt: new Date() },
    });
    await passTwoStep(other);
    expect((await call(t, other, 'GET', '/v1/admin/me')).statusCode).toBe(404);
  });

  it('grants credits with confirmation, freezes AI, suspends users and runs the kill switch', async () => {
    const notAdmin = await signup(t, uniqueEmail());
    await t.db.user.update({
      where: { id: notAdmin.userId },
      data: { emailVerifiedAt: new Date() },
    });
    await passTwoStep(notAdmin);
    // Verified with two-step, but not on the allowlist.
    expect((await call(t, notAdmin, 'GET', '/v1/admin/overview')).statusCode).toBe(404);

    const rootClient = adminClient;
    const root = { id: adminClient.userId };
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const org = await t.db.organization.findUniqueOrThrow({ where: { id: orgId } });

    const overview = await call(t, rootClient, 'GET', '/v1/admin/overview');
    expect(overview.statusCode, overview.body).toBe(200);
    expect(overview.json()).toMatchObject({ ai: { hostedAiEnabled: true } });

    const wrongConfirm = await call(t, rootClient, 'POST', `/v1/admin/studios/${orgId}/credits`, {
      amount: 500,
      reason: 'Beta tester thank-you',
      confirmSlug: 'not-it',
    });
    expect(wrongConfirm.statusCode).toBe(400);
    const granted = await call(t, rootClient, 'POST', `/v1/admin/studios/${orgId}/credits`, {
      amount: 500,
      reason: 'Beta tester thank-you',
      confirmSlug: org.slug,
    });
    expect(granted.statusCode, granted.body).toBe(204);
    const billing = await call(t, owner, 'GET', `/v1/orgs/${orgId}/billing`);
    expect(billing.json()).toMatchObject({ balances: { promo: 500 } });

    const detail = await call(t, rootClient, 'GET', `/v1/admin/studios/${orgId}`);
    expect(detail.statusCode).toBe(200);
    expect(JSON.stringify(detail.json())).not.toContain('conversation');

    const frozen = await call(t, rootClient, 'PUT', `/v1/admin/studios/${orgId}/freeze`, {
      frozen: true,
      reason: 'Card testing pattern',
      confirmSlug: org.slug,
    });
    expect(frozen.statusCode).toBe(204);
    const blocked = await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
      text: 'Can you summarize this week?',
    });
    expect(blocked.statusCode).toBe(403);
    await call(t, rootClient, 'PUT', `/v1/admin/studios/${orgId}/freeze`, {
      frozen: false,
      reason: 'Reviewed and cleared',
      confirmSlug: org.slug,
    });

    const off = await call(t, rootClient, 'PUT', '/v1/admin/flags/hosted-ai', {
      enabled: false,
      reason: 'Provider incident drill',
    });
    expect(off.statusCode).toBe(204);
    const paused = await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
      text: 'Can you summarize this week?',
    });
    expect(paused.statusCode).toBe(503);
    await call(t, rootClient, 'PUT', '/v1/admin/flags/hosted-ai', {
      enabled: true,
      reason: 'Drill finished, back on',
    });

    const suspended = await call(
      t,
      rootClient,
      'POST',
      `/v1/admin/users/${owner.userId}/suspension`,
      {
        suspended: true,
        reason: 'Abuse report under review',
      },
    );
    expect(suspended.statusCode).toBe(204);
    expect((await call(t, owner, 'GET', `/v1/orgs/${orgId}/billing`)).statusCode).toBe(401);
    const self = await call(t, rootClient, 'POST', `/v1/admin/users/${root.id}/suspension`, {
      suspended: true,
      reason: 'Should never be allowed',
    });
    expect(self.statusCode).toBe(403);

    const created = await call(t, rootClient, 'POST', '/v1/admin/beta-codes', {
      label: 'Discord cohort',
      credits: 300,
      maxUses: 2,
      expiresInDays: 30,
    });
    expect(created.statusCode, created.body).toBe(201);
    const { code } = created.json<{ code: string }>();
    expect(code).toMatch(/^SL-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const codes = await call(t, rootClient, 'GET', '/v1/admin/beta-codes');
    expect(JSON.stringify(codes.json())).not.toContain(code);

    const audit = await t.db.auditLog.findMany({
      where: { actorUserId: root.id, action: { startsWith: 'admin.' } },
    });
    expect(audit.map((row) => row.action).sort()).toEqual(
      [
        'admin.beta_code_created',
        'admin.credits_granted',
        'admin.flag_changed',
        'admin.flag_changed',
        'admin.studio_frozen',
        'admin.studio_unfrozen',
        'admin.user_suspended',
      ].sort(),
    );
  });

  it('runs invite-only sign-up, admin invites and member referral codes', async () => {
    const admin = adminClient;
    const signupWith = (email: string, accessCode?: string) =>
      call(t, null, 'POST', '/v1/auth/signup', {
        email,
        password: PASSWORD,
        displayName: 'Invited',
        ...(accessCode !== undefined ? { accessCode } : {}),
      });

    expect((await call(t, null, 'GET', '/v1/auth/signup-mode')).json()).toEqual({
      inviteOnly: false,
    });
    const member = await signup(t);
    expect(
      (
        await call(t, member, 'PUT', '/v1/admin/access/invite-only', {
          enabled: true,
          reason: 'Closed beta',
        })
      ).statusCode,
    ).toBe(404);

    const tooShort = await call(t, admin, 'PUT', '/v1/admin/access/invite-only', {
      enabled: true,
      reason: 'beta',
    });
    expect(tooShort.statusCode).toBe(400);
    expect(tooShort.json()).toMatchObject({
      error: {
        code: 'validation_failed',
        details: [{ path: 'reason', message: expect.stringMatching(/few words|8/i) }],
      },
    });
    expect((await call(t, null, 'GET', '/v1/auth/signup-mode')).json()).toEqual({
      inviteOnly: false,
    });

    const on = await call(t, admin, 'PUT', '/v1/admin/access/invite-only', {
      enabled: true,
      reason: 'Closed beta for the first testers',
    });
    expect(on.statusCode, on.body).toBe(204);
    expect((await call(t, null, 'GET', '/v1/auth/signup-mode')).json()).toEqual({
      inviteOnly: true,
    });
    const refused = await signupWith(uniqueEmail());
    expect(refused.statusCode, refused.body).toBe(403);

    const created = await call(t, admin, 'POST', '/v1/admin/access/invites', {
      label: 'First tester',
      email: null,
      maxUses: 1,
      expiresInDays: 7,
    });
    expect(created.statusCode, created.body).toBe(201);
    const { code } = created.json<{ code: string; link: string }>();
    expect((await signupWith(uniqueEmail(), code)).statusCode).toBe(201);
    expect((await signupWith(uniqueEmail(), code)).statusCode).toBe(400);

    // A member's referral code also lets a friend in.
    const referral = await call(t, member, 'POST', '/v1/auth/referral');
    expect(referral.statusCode, referral.body).toBe(201);
    const mine = referral.json<{ code: string; link: string }>();
    expect(mine.link).toContain(`/signup?invite=${mine.code}`);
    expect((await signupWith(uniqueEmail(), mine.code)).statusCode).toBe(201);
    const access = await call(t, admin, 'GET', '/v1/admin/access');
    expect(access.json()).toMatchObject({ inviteOnly: true });
    expect(access.json<{ referrals: { status: string }[] }>().referrals[0]?.status).toBe('PENDING');

    await call(t, admin, 'PUT', '/v1/admin/access/invite-only', {
      enabled: false,
      reason: 'Opening sign-up again',
    });
    expect((await signupWith(uniqueEmail())).statusCode).toBe(201);
  });
});
