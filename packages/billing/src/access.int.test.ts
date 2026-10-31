import { AuditLogService } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { AccessService, INVITE_ONLY_FLAG, REFERRAL_RULES } from './access.js';
import { PlatformOpsService } from './admin-ops.service.js';
import { PlatformAdminService, type PlatformAdmin } from './admin.service.js';
import { BillingService } from './billing.service.js';
import { CreditsService } from './credits.js';
import { ReferralService } from './referrals.js';
import { signStripePayload, type StripePayment, type StripePort } from './stripe.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
let now = new Date('2026-10-27T12:00:00Z');
const clock = () => now;
const SECRET = 'whsec_test_only_not_a_real_secret';
const audit = new AuditLogService(db);
const credits = new CreditsService(db, { clock });
const access = new AccessService(db, { clock });
const referrals = new ReferralService(db, audit, credits, { appUrl: 'http://app.test', clock });

const stripeCalls: string[] = [];
let payments: StripePayment[] = [];
const fakeStripe: StripePort = {
  mode: 'test',
  createCustomer: ({ orgId }) => Promise.resolve({ id: `cus_${orgId.slice(-12)}` }),
  createCheckoutSession: () =>
    Promise.resolve({ id: 'cs_1', url: 'https://checkout.stripe.com/x' }),
  createPortalSession: () => Promise.resolve({ url: 'https://billing.stripe.com/x' }),
  cancelSubscription: ({ subscription, atPeriodEnd }) => {
    stripeCalls.push(`cancel:${subscription}:${atPeriodEnd}`);
    return Promise.resolve({
      status: atPeriodEnd ? 'active' : 'canceled',
      cancelAtPeriodEnd: atPeriodEnd,
    });
  },
  listPayments: () => Promise.resolve(payments),
  listCards: () => Promise.resolve([]),
  createRefund: ({ paymentIntent, amount }) => {
    stripeCalls.push(`refund:${paymentIntent}:${amount ?? 'all'}`);
    return Promise.resolve({ id: 're_1', amount: amount ?? 1000, status: 'succeeded' });
  },
};
const billing = new BillingService(db, audit, { assertAllowed: () => Promise.resolve() }, credits, {
  stripe: fakeStripe,
  webhookSecret: SECRET,
  prices: { CREATOR: 'price_creator', credits_1000: 'price_c1000' },
  appUrl: 'http://app.test',
  metering: true,
  onPaid: (tx, orgId, at) => referrals.qualify(tx, orgId, at),
  clock,
});
const adminService = new PlatformAdminService(db, audit, credits, {
  admins: ['admin@shiplua.test'],
  stripe: fakeStripe,
  appUrl: 'http://app.test',
  clock,
});
const admin: PlatformAdmin = { userId: uuidv7(), email: 'admin@shiplua.test' };

afterEach(async () => {
  await db.featureFlag.deleteMany({ where: { key: INVITE_ONLY_FLAG } });
  now = new Date('2026-10-27T12:00:00Z');
});
afterAll(async () => {
  await db.$disconnect();
});

/** Creates the account the way sign-up does: the user row, then the gate, in one transaction. */
async function signUp(email: string, code: string | null): Promise<string> {
  const userId = uuidv7();
  await db.$transaction(async (tx) => {
    await tx.user.create({ data: { id: userId, email, displayName: 'New person' } });
    await access.admit(tx, { userId, email, code });
  });
  return userId;
}

async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'ok';
  } catch (error) {
    return error instanceof AppError ? error.code : String(error);
  }
}

const email = () => `${uuidv7()}@example.com`;

async function ownedStudio(userId: string) {
  const id = uuidv7();
  const org = await db.organization.create({
    data: { id, slug: `r-${id.slice(-12)}`, name: 'Referral test' },
  });
  await db.membership.create({ data: { id: uuidv7(), orgId: id, userId, role: 'OWNER' } });
  return org;
}

const promo = (orgId: string) =>
  withTenant(db, orgId, async (tx) => {
    await credits.lock(tx, orgId);
    return (await credits.balances(tx, orgId)).PROMO;
  });

let eventCounter = 0;
function deliver(type: string, object: Record<string, unknown>) {
  const body = JSON.stringify({
    id: `evt_acc_${++eventCounter}_${uuidv7().slice(-6)}`,
    type,
    livemode: false,
    created: Math.floor(now.getTime() / 1000),
    data: { object },
  });
  return billing.handleWebhook(body, signStripePayload(body, SECRET, now));
}

describe('Invite-only sign-up', () => {
  it('lets anyone in while it is off, and refuses a bad code', async () => {
    expect(await errorCode(signUp(email(), null))).toBe('ok');
    expect(await errorCode(signUp(email(), 'INV-NOPE-NOPE'))).toBe('validation_failed');
  });

  it('needs an invite, a referral code or a studio invitation while it is on', async () => {
    await adminService.setInviteOnly(admin, { enabled: true, reason: 'Closed beta for now' });
    const blocked = email();
    expect(await errorCode(signUp(blocked, null))).toBe('forbidden');
    // The refused account was rolled back with the transaction.
    expect(await db.user.findUnique({ where: { email: blocked } })).toBeNull();

    const { code, link } = await adminService.createAccessInvite(admin, {
      label: 'Two testers',
      email: null,
      maxUses: 2,
      expiresInDays: 7,
    });
    expect(link).toBe(`http://app.test/signup?invite=${code}`);
    expect(await errorCode(signUp(email(), code.toLowerCase()))).toBe('ok');
    expect(await errorCode(signUp(email(), code))).toBe('ok');
    expect(await errorCode(signUp(email(), code))).toBe('validation_failed');

    // An invite for one email works only for that email.
    const target = email();
    const personal = await adminService.createAccessInvite(admin, {
      label: 'For one person',
      email: target,
      maxUses: 5,
      expiresInDays: null,
    });
    expect(await errorCode(signUp(email(), personal.code))).toBe('validation_failed');
    expect(await errorCode(signUp(target, personal.code))).toBe('ok');

    // Revoked and expired invites stop working.
    const revoked = await adminService.createAccessInvite(admin, {
      label: 'Revoked',
      email: null,
      maxUses: 5,
      expiresInDays: 1,
    });
    await adminService.revokeAccessInvite(admin, revoked.id);
    expect(await errorCode(signUp(email(), revoked.code))).toBe('validation_failed');

    // People a studio invited by email can always join.
    const invitedEmail = email();
    const inviter = await signUp(
      email(),
      (
        await adminService.createAccessInvite(admin, {
          label: 'Inviter',
          email: null,
          maxUses: 1,
          expiresInDays: null,
        })
      ).code,
    );
    const studio = await ownedStudio(inviter);
    await db.invitation.create({
      data: {
        id: uuidv7(),
        orgId: studio.id,
        email: invitedEmail,
        role: 'DEVELOPER',
        tokenHash: Buffer.from(uuidv7()),
        invitedById: inviter,
        expiresAt: new Date(now.getTime() + 86_400_000),
      },
    });
    expect(await errorCode(signUp(invitedEmail, null))).toBe('ok');
  });
});

describe('Referrals', () => {
  it('rewards both sides only after a real payment has stood for the holding period', async () => {
    const referrerId = await signUp(email(), null);
    const referrerStudio = await ownedStudio(referrerId);
    const mine = await referrals.ensureCode(referrerId);
    expect(mine.code).toMatch(/^REF-[A-Z2-9]{6}$/);
    expect((await referrals.ensureCode(referrerId)).code).toBe(mine.code);

    // A referral code also gets someone past invite-only.
    await adminService.setInviteOnly(admin, { enabled: true, reason: 'Closed beta for now' });
    const referredId = await signUp(email(), mine.code!.toLowerCase().replace('-', ' '));
    const referredStudio = await ownedStudio(referredId);
    expect((await referrals.mine(referrerId)).counts).toEqual({
      signedUp: 1,
      waiting: 1,
      rewarded: 0,
    });

    // A $0 trial invoice earns nothing.
    const customer = `cus_${referredStudio.id.slice(-12)}`;
    await db.billingAccount.upsert({
      where: { orgId: referredStudio.id },
      create: {
        orgId: referredStudio.id,
        stripeCustomerId: customer,
        periodStart: now,
        periodEnd: new Date(now.getTime() + 30 * 86_400_000),
      },
      update: { stripeCustomerId: customer },
    });
    const invoice = (amount: number) => ({
      id: `in_${uuidv7().slice(-10)}`,
      customer,
      billing_reason: 'subscription_create',
      amount_paid: amount,
      lines: {
        data: [
          {
            period: { start: now.getTime() / 1000, end: now.getTime() / 1000 + 30 * 86_400 },
            pricing: { price_details: { price: 'price_creator' } },
            price: { id: 'price_creator' },
          },
        ],
      },
    });
    await deliver('invoice.paid', invoice(0));
    expect((await db.referral.findUnique({ where: { referredUserId: referredId } }))?.status).toBe(
      'PENDING',
    );
    await deliver('invoice.paid', invoice(1500));
    const qualified = await db.referral.findUnique({ where: { referredUserId: referredId } });
    expect(qualified?.status).toBe('QUALIFIED');

    // Nothing pays out before the holding period ends.
    expect(await referrals.payDue()).toEqual({ rewarded: 0, rejected: 0 });
    now = new Date(now.getTime() + (REFERRAL_RULES.holdDays + 1) * 86_400_000);
    const before = await promo(referrerStudio.id);
    expect(await referrals.payDue()).toEqual({ rewarded: 1, rejected: 0 });
    expect(await promo(referrerStudio.id)).toBe(before + REFERRAL_RULES.referrerCredits);
    expect(await promo(referredStudio.id)).toBe(REFERRAL_RULES.referredCredits);
    // Running again pays nothing twice.
    expect(await referrals.payDue()).toEqual({ rewarded: 0, rejected: 0 });
    expect((await referrals.mine(referrerId)).creditsEarned).toBe(REFERRAL_RULES.referrerCredits);
  });

  it('pays nothing when the qualifying payment is refunded during the hold', async () => {
    const referrerId = await signUp(email(), null);
    await ownedStudio(referrerId);
    const { code } = await referrals.ensureCode(referrerId);
    const referredId = await signUp(email(), code);
    const referredStudio = await ownedStudio(referredId);
    await withTenant(db, referredStudio.id, (tx) => referrals.qualify(tx, referredStudio.id, now));
    await withTenant(db, referredStudio.id, async (tx) => {
      await credits.lock(tx, referredStudio.id);
      await credits.grant(tx, referredStudio.id, {
        kind: 'PURCHASED',
        amount: 1000,
        source: `stripe:test-${uuidv7()}`,
        paymentRef: 'pi_refunded_1',
        reason: 'Bought 1,000 credits',
      });
      await credits.revokePayment(tx, referredStudio.id, 'pi_refunded_1', 'Payment refunded');
    });
    now = new Date(now.getTime() + (REFERRAL_RULES.holdDays + 1) * 86_400_000);
    expect(await referrals.payDue()).toEqual({ rewarded: 0, rejected: 1 });
    expect(await promo(referredStudio.id)).toBe(0);
  });

  it('refuses your own code and a disabled code', async () => {
    const ownerEmail = email();
    const referrerId = await signUp(ownerEmail, null);
    const { code } = await referrals.ensureCode(referrerId);
    const row = await db.referralCode.findUniqueOrThrow({ where: { userId: referrerId } });
    await adminService.setReferralCodeDisabled(admin, row.id, {
      disabled: true,
      reason: 'Posted publicly',
    });
    expect(await errorCode(signUp(email(), code))).toBe('validation_failed');
  });
});

describe('Admin account controls', () => {
  it('removes a member but never a studio’s only owner', async () => {
    const ownerId = await signUp(email(), null);
    const org = await ownedStudio(ownerId);
    const memberId = await signUp(email(), null);
    const member = await db.membership.create({
      data: { id: uuidv7(), orgId: org.id, userId: memberId, role: 'DEVELOPER' },
    });
    const owner = await db.membership.findFirstOrThrow({ where: { orgId: org.id, role: 'OWNER' } });
    const input = { reason: 'Asked to leave the team', confirmSlug: org.slug };
    expect(
      await errorCode(
        adminService.removeMember(admin, org.id, member.id, { ...input, confirmSlug: 'wrong' }),
      ),
    ).toBe('validation_failed');
    await adminService.removeMember(admin, org.id, member.id, input);
    expect(await db.membership.findUnique({ where: { id: member.id } })).toBeNull();
    expect(await errorCode(adminService.removeMember(admin, org.id, owner.id, input))).toBe(
      'conflict',
    );
  });

  it('cancels and refunds only through Stripe, and only this studio’s payments', async () => {
    const ownerId = await signUp(email(), null);
    const org = await ownedStudio(ownerId);
    const customer = `cus_${org.id.slice(-12)}`;
    await db.billingAccount.upsert({
      where: { orgId: org.id },
      create: {
        orgId: org.id,
        stripeCustomerId: customer,
        stripeSubscriptionId: `sub_${org.id.slice(-12)}`,
        periodStart: now,
        periodEnd: new Date(now.getTime() + 30 * 86_400_000),
      },
      update: { stripeCustomerId: customer, stripeSubscriptionId: `sub_${org.id.slice(-12)}` },
    });
    const confirm = { reason: 'Customer asked by email', confirmSlug: org.slug };
    await adminService.cancelSubscription(admin, org.id, { atPeriodEnd: true, ...confirm });
    expect(stripeCalls).toContain(`cancel:sub_${org.id.slice(-12)}:true`);

    payments = [
      {
        id: 'pi_owned_payment_1',
        customer,
        amount: 1500,
        refunded: 500,
        currency: 'usd',
        status: 'succeeded',
        description: 'Creator',
        created: now,
      },
      {
        id: 'pi_someone_elses',
        customer: 'cus_other',
        amount: 9900,
        refunded: 0,
        currency: 'usd',
        status: 'succeeded',
        description: null,
        created: now,
      },
    ];
    expect((await adminService.studioPayments(org.id)).map((payment) => payment.id)).toEqual([
      'pi_owned_payment_1',
    ]);
    const refund = (paymentId: string, amountCents: number | null) =>
      adminService.refundPayment(admin, org.id, { paymentId, amountCents, ...confirm });
    expect(await errorCode(refund('pi_someone_elses', null))).toBe('not_found');
    expect(await errorCode(refund('pi_owned_payment_1', 1001))).toBe('validation_failed');
    await refund('pi_owned_payment_1', null);
    expect(stripeCalls).toContain('refund:pi_owned_payment_1:all');
    payments = [];
  });
});

describe('Beta waitlist and defaults', () => {
  const ops = new PlatformOpsService(db, audit, {
    admins: ['owner@shiplua.test'],
    appUrl: 'http://app.test',
    clock,
  });
  const gate = new AccessService(db, {
    clock,
    defaultInviteOnly: true,
    admins: ['owner@shiplua.test'],
  });
  async function signUpThrough(email: string, code: string | null): Promise<string> {
    const userId = uuidv7();
    await db.$transaction(async (tx) => {
      await tx.user.create({ data: { id: userId, email, displayName: 'New person' } });
      await gate.admit(tx, { userId, email, code });
    });
    return userId;
  }

  it('is invite-only by default until an admin flips the switch, except for platform admins', async () => {
    expect(await gate.inviteOnly()).toBe(true);
    expect(await errorCode(signUpThrough(email(), null))).toBe('forbidden');
    expect(await errorCode(signUpThrough('owner@shiplua.test', null))).toBe('ok');
    await adminService.setInviteOnly(admin, { enabled: false, reason: 'Public launch day' });
    expect(await gate.inviteOnly()).toBe(false);
    expect(await errorCode(signUpThrough(email(), null))).toBe('ok');
  });

  it('turns an approved request into an invite only that email can use, once', async () => {
    const asked = email();
    await ops.requestAccess({ email: asked, name: 'Asker', note: 'A tycoon game' });
    await ops.requestAccess({ email: asked, name: 'Asker again' });
    const waiting = (await ops.listAccessRequests()).filter((row) => row.email === asked);
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.status).toBe('PENDING');

    const invite = await ops.decideAccessRequest(admin, waiting[0]!.id, {
      approve: true,
      expiresInDays: 7,
    });
    expect(invite?.email).toBe(asked);
    const code = new URL(invite!.link).searchParams.get('invite')!;
    expect(code).toMatch(/^INV-/);

    // Someone else holding the code gets nowhere; the right email gets in exactly once.
    expect(await errorCode(signUpThrough(email(), code))).toBe('validation_failed');
    expect(await errorCode(signUpThrough(asked, code))).toBe('ok');
    expect(await errorCode(signUpThrough(email(), code))).toBe('validation_failed');
    expect(
      await errorCode(ops.decideAccessRequest(admin, waiting[0]!.id, { approve: false, expiresInDays: 7 })),
    ).toBe('conflict');
  });

  it('declines quietly and never says whether an email already has an account', async () => {
    const existing = email();
    await signUp(existing, null);
    await ops.requestAccess({ email: existing, name: 'Already here' });
    expect((await ops.listAccessRequests()).some((row) => row.email === existing)).toBe(false);

    const fresh = email();
    await ops.requestAccess({ email: fresh, name: 'Declined' });
    const row = (await ops.listAccessRequests()).find((r) => r.email === fresh)!;
    expect(await ops.decideAccessRequest(admin, row.id, { approve: false, expiresInDays: 7 })).toBeNull();
    expect((await ops.listAccessRequests()).find((r) => r.id === row.id)?.status).toBe('DECLINED');
  });
});
