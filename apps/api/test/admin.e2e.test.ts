import { randomUUID } from 'node:crypto';
import { base32Decode, totpCode, totpStep } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PASSWORD,
  WEB_ORIGIN,
  call,
  createOrg,
  sessionCookieFrom,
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

async function currentPolicyVersions() {
  const current = await call(t, null, 'GET', '/v1/auth/policies/current');
  const docs = current.json<{ documents: { kind: string; version: string }[] }>().documents;
  const termsVersion = docs.find((d) => d.kind === 'TERMS')?.version;
  const dataUseVersion = docs.find((d) => d.kind === 'DATA_USE')?.version;
  if (!termsVersion || !dataUseVersion) {
    throw new Error('signup test: current policies missing');
  }
  return { termsVersion, dataUseVersion, ageConfirmed: true as const };
}

describe('platform admin API', () => {
  it('requires an invite by default and rolls back refused accounts', async () => {
    await t.db.featureFlag.deleteMany({ where: { key: 'invite_only' } });
    try {
      expect((await call(t, null, 'GET', '/v1/auth/signup-mode')).json()).toEqual({
        inviteOnly: true,
      });
      const email = uniqueEmail();
      const response = await call(t, null, 'POST', '/v1/auth/signup', {
        email,
        password: PASSWORD,
        displayName: 'Blocked',
        ...(await currentPolicyVersions()),
      });
      expect(response.statusCode).toBe(403);
      expect(response.cookies).toHaveLength(0);
      expect(await t.db.user.findUnique({ where: { email } })).toBeNull();
    } finally {
      await t.db.featureFlag.create({ data: { key: 'invite_only', enabled: false } });
    }
  });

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

    await t.db.externalIdentity.create({
      data: {
        id: randomUUID(),
        userId: owner.userId,
        provider: 'ROBLOX',
        subject: String(Math.floor(Math.random() * 1e12)),
      },
    });
    const overview = await call(t, rootClient, 'GET', '/v1/admin/overview');
    expect(overview.statusCode, overview.body).toBe(200);
    expect(overview.json()).toMatchObject({
      ai: { hostedAiEnabled: true },
      robloxOAuth: { limit: 10, warnAt: 8, users: expect.any(Number) },
    });
    expect(overview.json<{ robloxOAuth: { users: number } }>().robloxOAuth.users).toBeGreaterThan(
      0,
    );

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
    const gifted = await call(t, owner, 'GET', '/v1/inbox');
    expect(gifted.statusCode).toBe(200);
    expect(
      gifted
        .json<{ items: { kind: string; title: string }[] }>()
        .items.some((item) => item.kind === 'GIFT' && item.title.includes('500')),
    ).toBe(true);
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
    const signupWith = async (email: string, accessCode?: string) =>
      call(t, null, 'POST', '/v1/auth/signup', {
        email,
        password: PASSWORD,
        displayName: 'Invited',
        ...(accessCode !== undefined ? { accessCode } : {}),
        ...(await currentPolicyVersions()),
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

    const inviteBody = { label: 'Tester', email: null, maxUses: 1, expiresInDays: 7 };
    expect((await call(t, null, 'POST', '/v1/admin/access/invites', inviteBody)).statusCode).toBe(
      401,
    );
    expect((await call(t, member, 'POST', '/v1/admin/access/invites', inviteBody)).statusCode).toBe(
      404,
    );
    expect(
      (await call(t, admin, 'POST', '/v1/admin/access/invites', { ...inviteBody, maxUses: 0 }))
        .statusCode,
    ).toBe(400);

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

    // Reusable referral codes do not authorize account creation.
    const referral = await call(t, member, 'POST', '/v1/auth/referral');
    expect(referral.statusCode, referral.body).toBe(201);
    const mine = referral.json<{ code: string; link: string }>();
    expect(mine.link).toContain(`/signup#invite=${mine.code}`);
    expect(mine.link).not.toContain('?invite=');
    expect((await signupWith(uniqueEmail(), mine.code)).statusCode).toBe(400);
    const access = await call(t, admin, 'GET', '/v1/admin/access');
    expect(access.json()).toMatchObject({ inviteOnly: true });

    await call(t, admin, 'PUT', '/v1/admin/access/invite-only', {
      enabled: false,
      reason: 'Opening sign-up again',
    });
    expect((await signupWith(uniqueEmail())).statusCode).toBe(201);
  });

  it('turns off many invites at once, staff only, with a 200-id cap', async () => {
    const admin = adminClient;
    const member = await signup(t);
    const make = async (maxUses: number) =>
      (
        await call(t, admin, 'POST', '/v1/admin/access/invites', {
          label: 'Bulk',
          email: null,
          maxUses,
          expiresInDays: 7,
        })
      ).json<{ id: string; code: string }>();
    const one = await make(1);
    const two = await make(2);
    const url = '/v1/admin/access/invites/revoke';

    const single = await call(t, member, 'POST', `/v1/admin/access/invites/${one.id}/revoke`);
    const bulkAsMember = await call(t, member, 'POST', url, { ids: [one.id] });
    expect(bulkAsMember.statusCode).toBe(single.statusCode);
    const errorOf = (res: typeof single) => {
      const { code, message } = res.json<{ error: { code: string; message: string } }>().error;
      return { code, message };
    };
    expect(errorOf(bulkAsMember)).toEqual(errorOf(single));
    expect((await call(t, null, 'POST', url, { ids: [one.id] })).statusCode).toBe(401);

    const ids = Array.from({ length: 201 }, () => randomUUID());
    expect((await call(t, admin, 'POST', url, { ids })).statusCode).toBe(400);
    expect((await call(t, admin, 'POST', url, { ids: ids.slice(0, 200) })).statusCode).toBe(200);
    expect((await call(t, admin, 'POST', url, { ids: [] })).statusCode).toBe(400);
    expect((await call(t, admin, 'POST', url, { ids: [one.id], extra: 1 })).statusCode).toBe(400);

    const unknown = randomUUID();
    const first = await call(t, admin, 'POST', url, { ids: [one.id, two.id, unknown] });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toEqual({
      revoked: expect.arrayContaining([one.id, two.id]),
      skipped: [unknown],
    });
    expect(first.body).not.toContain(one.code);
    const second = await call(t, admin, 'POST', url, { ids: [one.id, two.id] });
    expect(second.json()).toEqual({
      revoked: [],
      skipped: expect.arrayContaining([one.id, two.id]),
    });
    const access = await call(t, admin, 'GET', '/v1/admin/access');
    const rows = access.json<{ invites: { id: string; active: boolean }[] }>().invites;
    expect(rows.find((row) => row.id === one.id)?.active).toBe(false);
  });

  it('kicks sessions, bans an address and a browser, and sends an inbox message', async () => {
    const admin = adminClient;
    const device = randomUUID().replaceAll('-', '');
    const ip = `203.0.113.${50 + Math.floor(Math.random() * 200)}`;
    const email = uniqueEmail();
    const signed = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/json',
        'x-device-id': device,
      },
      remoteAddress: ip,
      payload: {
        email,
        password: PASSWORD,
        displayName: 'Ban Target',
        ...(await currentPolicyVersions()),
      },
    });
    expect(signed.statusCode, signed.body).toBe(201);
    const created = signed.json<{ user: { id: string }; csrfToken: string }>();
    const person: Client = {
      cookie: sessionCookieFrom(signed),
      csrfToken: created.csrfToken,
      userId: created.user.id,
      email,
    };
    const orgId = await createOrg(t, person);
    const org = await t.db.organization.findUniqueOrThrow({ where: { id: orgId } });

    const sent = await call(t, admin, 'POST', `/v1/admin/users/${person.userId}/message`, {
      title: 'About your studio',
      body: 'We looked at the report you sent.',
      reason: 'Following up on a report',
    });
    expect(sent.statusCode, sent.body).toBe(204);
    const box = await call(t, person, 'GET', '/v1/inbox');
    expect(
      box
        .json<{ items: { kind: string; title: string }[] }>()
        .items.some((item) => item.kind === 'ADMIN' && item.title === 'About your studio'),
    ).toBe(true);

    const kicked = await call(t, admin, 'POST', `/v1/admin/users/${person.userId}/kick`, {
      reason: 'Signed-in on a shared computer',
    });
    expect(kicked.statusCode).toBe(204);
    expect((await call(t, person, 'GET', '/v1/auth/me')).statusCode).toBe(401);

    const detail = await call(t, admin, 'GET', `/v1/admin/users/${person.userId}`);
    expect(detail.statusCode).toBe(200);
    // The kicked session is already revoked, so ban the browser from a fresh sign-in.
    const again = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/json',
        'x-device-id': device,
      },
      remoteAddress: '198.51.100.20',
      payload: { email, password: PASSWORD },
    });
    expect(again.statusCode, again.body).toBe(200);
    const open = await call(t, admin, 'GET', `/v1/admin/users/${person.userId}`);
    const sessionId = open.json<{ sessions: { id: string; device: string | null }[] }>().sessions[0]
      ?.id;
    expect(sessionId).toBeTruthy();
    const deviceBan = await call(
      t,
      admin,
      'POST',
      `/v1/admin/users/${person.userId}/sessions/${sessionId}/device-ban`,
      { reason: 'Repeated signup abuse from this browser' },
    );
    expect(deviceBan.statusCode, deviceBan.body).toBe(204);
    const blockedBrowser = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/json',
        'x-device-id': device,
      },
      remoteAddress: '198.51.100.21',
      payload: { email, password: PASSWORD },
    });
    expect(blockedBrowser.statusCode).toBe(403);

    const ipBan = await call(t, admin, 'POST', '/v1/admin/bans/ip', {
      ip,
      reason: 'Credential stuffing from this address',
      expiresInDays: 7,
    });
    expect(ipBan.statusCode, ipBan.body).toBe(204);
    const blockedIp = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      remoteAddress: ip,
      payload: { email: uniqueEmail(), password: PASSWORD },
    });
    expect(blockedIp.statusCode).toBe(403);

    const reset = await call(t, admin, 'POST', `/v1/admin/studios/${orgId}/subscription/reset`, {
      reason: 'Closing out a test subscription',
      confirmSlug: org.slug,
    });
    expect(reset.statusCode, reset.body).toBe(204);
  });
});
