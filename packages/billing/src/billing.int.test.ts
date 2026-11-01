import { AuditLogService } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant, type Organization } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import {
  BillingService,
  hashBetaCode,
  type BillingMemberContext,
  type PurchaseConfirmation,
} from './billing.service.js';
import { CreditsService } from './credits.js';
import { signStripePayload, verifyStripeWebhook, type StripePort } from './stripe.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const now = new Date('2026-10-27T12:00:00Z');
const SECRET = 'whsec_test_only_not_a_real_secret';

afterAll(async () => {
  await db.$disconnect();
});

const calls: string[] = [];
const fakeStripe: StripePort = {
  mode: 'test',
  createCustomer: ({ orgId }) => {
    calls.push('customer');
    return Promise.resolve({ id: `cus_${orgId.slice(-12)}` });
  },
  createCheckoutSession: (input) => {
    calls.push(`checkout:${input.item}:${input.trialDays ?? 0}`);
    return Promise.resolve({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
  },
  createPortalSession: () => Promise.resolve({ url: 'https://billing.stripe.com/p/session/x' }),
  cancelSubscription: () => Promise.reject(new Error('not used here')),
  changeSubscriptionPlan: () => Promise.reject(new Error('not used here')),
  listPayments: () => Promise.resolve([]),
  listCards: () => Promise.resolve([]),
  createRefund: () => Promise.reject(new Error('not used here')),
};
const prices = {
  CREATOR: 'price_creator',
  STUDIO: 'price_studio',
  STUDIO_PRO: 'price_pro',
  credits_1000: 'price_c1000',
  credits_3000: 'price_c3000',
};
// These suites test packs and Stripe on an Individual studio, so give Individual hosted AI here.
const credits = new CreditsService(db, {
  clock: () => now,
  aiTerms: { FREE: { monthlyCredits: 200, setupCredits: 50, hostedTiers: ['lite'] } },
});
const allowAll = { assertAllowed: () => Promise.resolve() };
const billing = new BillingService(db, new AuditLogService(db), allowAll, credits, {
  stripe: fakeStripe,
  webhookSecret: SECRET,
  prices,
  appUrl: 'http://localhost:3000',
  metering: true,
  clock: () => now,
});

// The real plan terms: Individual has no shipLua AI.
const realCredits = new CreditsService(db, { clock: () => now });
const real = new BillingService(db, new AuditLogService(db), allowAll, realCredits, {
  stripe: fakeStripe,
  webhookSecret: SECRET,
  prices,
  appUrl: 'http://localhost:3000',
  metering: true,
  clock: () => now,
});

async function studio(): Promise<BillingMemberContext> {
  const id = uuidv7();
  const userId = uuidv7();
  const org: Organization = await db.organization.create({
    data: { id, slug: `b-${id.slice(-12)}`, name: 'Billing test' },
  });
  await db.user.create({
    data: { id: userId, email: `${userId}@example.com`, displayName: 'Owner' },
  });
  return { org, membership: { userId, role: 'OWNER' } };
}

let eventCounter = 0;
function send(type: string, object: Record<string, unknown>, livemode = false) {
  const body = JSON.stringify({
    id: `evt_test_${++eventCounter}_${uuidv7().slice(-6)}`,
    type,
    livemode,
    created: Math.floor(now.getTime() / 1000),
    data: { object },
  });
  return { body, signature: signStripePayload(body, SECRET, now) };
}
const deliver = ({ body, signature }: { body: string; signature: string }) =>
  billing.handleWebhook(body, signature);

const balance = (orgId: string) =>
  withTenant(db, orgId, async (tx) => {
    await credits.lock(tx, orgId);
    return credits.balances(tx, orgId);
  });

describe('Stripe webhook signatures', () => {
  it('accepts only the exact signed body within five minutes', () => {
    const body = JSON.stringify({
      id: 'evt_1',
      type: 'x',
      livemode: false,
      created: 0,
      data: { object: {} },
    });
    const header = signStripePayload(body, SECRET, now);
    expect(verifyStripeWebhook(body, header, SECRET, now).id).toBe('evt_1');
    const refused = (fn: () => unknown) => {
      try {
        fn();
        return 'accepted';
      } catch (error) {
        return error instanceof AppError ? error.code : 'other';
      }
    };
    expect(refused(() => verifyStripeWebhook(`${body} `, header, SECRET, now))).toBe('forbidden');
    expect(refused(() => verifyStripeWebhook(body, header, 'whsec_other', now))).toBe('forbidden');
    expect(refused(() => verifyStripeWebhook(body, undefined, SECRET, now))).toBe('forbidden');
    const late = new Date(now.getTime() + 301_000);
    expect(refused(() => verifyStripeWebhook(body, header, SECRET, late))).toBe('forbidden');
  });
});

describe('BillingService', () => {
  it('recreates a Stripe customer that Stripe no longer has', async () => {
    const ctx = await studio();
    const orgId = ctx.org.id;
    const made: string[] = [];
    const recreating = new BillingService(db, new AuditLogService(db), allowAll, credits, {
      stripe: {
        ...fakeStripe,
        createCustomer: ({ attempt }) => {
          made.push(attempt ?? 'first');
          return Promise.resolve({ id: `cus_${made.length}_${orgId.slice(-8)}` });
        },
        customerExists: (customer) => Promise.resolve(!customer.startsWith('cus_1_')),
      },
      webhookSecret: SECRET,
      prices,
      appUrl: 'http://localhost:3000',
      metering: true,
      clock: () => now,
    });
    await recreating.checkout(
      ctx,
      { kind: 'credits', pack: 'credits_1000', startNow: true },
      'o@example.com',
    );
    await recreating.checkout(
      ctx,
      { kind: 'credits', pack: 'credits_1000', startNow: true },
      'o@example.com',
    );
    expect(made).toEqual(['first', String(now.getTime())]);
    const account = await db.billingAccount.findUniqueOrThrow({ where: { orgId } });
    expect(account.stripeCustomerId).toBe(`cus_2_${orgId.slice(-8)}`);
  });

  it('grants purchased credits once, only from the verified webhook, and revokes on refund', async () => {
    const ctx = await studio();
    const orgId = ctx.org.id;
    const { url } = await billing.checkout(
      ctx,
      { kind: 'credits', pack: 'credits_1000', startNow: true },
      'owner@example.com',
    );
    expect(url).toContain('checkout.stripe.com');
    // Coming back from checkout changes nothing by itself.
    expect((await balance(orgId)).PURCHASED).toBe(0);

    const customer = `cus_${orgId.slice(-12)}`;
    const paid = {
      id: `cs_${uuidv7()}`,
      object: 'checkout.session',
      mode: 'payment',
      payment_status: 'paid',
      customer,
      currency: 'usd',
      amount_total: 1000,
      payment_intent: `pi_${orgId.slice(-12)}`,
      metadata: { org_id: orgId, item: 'credits_1000' },
    };
    const event = send('checkout.session.completed', paid);
    expect(await deliver(event)).toEqual({ status: 'processed' });
    // Stripe retries the same event: nothing is granted twice.
    expect(await deliver(event)).toEqual({ status: 'duplicate' });
    expect((await balance(orgId)).PURCHASED).toBe(1000);

    // A session that paid less than the listed price is held for review, not granted.
    const short = send('checkout.session.completed', {
      ...paid,
      id: `cs_${uuidv7()}`,
      amount_total: 100,
    });
    expect(await deliver(short)).toEqual({ status: 'needs_review' });
    expect((await balance(orgId)).PURCHASED).toBe(1000);

    await deliver(
      send('charge.refunded', { id: 'ch_1', customer, payment_intent: paid.payment_intent }),
    );
    expect((await balance(orgId)).PURCHASED).toBe(0);
    const account = await db.billingAccount.findUniqueOrThrow({ where: { orgId } });
    expect(account.frozenAt).toBeNull();
  });

  it('runs a card-backed trial, then grants the plan allowance on each paid invoice', async () => {
    const ctx = await studio();
    const orgId = ctx.org.id;
    calls.length = 0;
    await billing.checkout(
      ctx,
      { kind: 'plan', plan: 'STUDIO', startNow: true },
      'owner@example.com',
    );
    expect(calls).toEqual(['customer', 'checkout:STUDIO:7']);
    const customer = `cus_${orgId.slice(-12)}`;
    const start = Math.floor(now.getTime() / 1000);
    const subscription = {
      id: `sub_${orgId.slice(-12)}`,
      customer,
      status: 'trialing',
      trial_end: start + 7 * 86_400,
      cancel_at_period_end: false,
      items: {
        data: [
          {
            price: { id: 'price_studio' },
            current_period_start: start,
            current_period_end: start + 7 * 86_400,
          },
        ],
      },
    };
    await deliver(send('customer.subscription.created', subscription));
    let overview = await billing.overview(ctx);
    expect(overview).toMatchObject({ plan: 'STUDIO', status: 'TRIALING', trialAvailable: false });
    // The trial is capped well below the plan's allowance.
    expect(overview.balances.monthly).toBe(300);

    const periodStart = start + 7 * 86_400;
    await deliver(
      send('invoice.paid', {
        id: 'in_1',
        customer,
        billing_reason: 'subscription_cycle',
        amount_paid: 3900,
        lines: {
          data: [
            {
              price: { id: 'price_studio' },
              period: { start: periodStart, end: periodStart + 30 * 86_400 },
            },
          ],
        },
      }),
    );
    await deliver(send('customer.subscription.updated', { ...subscription, status: 'active' }));
    overview = await billing.overview(ctx);
    expect(overview).toMatchObject({ status: 'ACTIVE', effectivePlan: 'STUDIO' });
    expect(overview.balances.monthly).toBeGreaterThanOrEqual(3000);

    // A second plan checkout is refused while the subscription is live.
    await expect(
      billing.checkout(ctx, { kind: 'plan', plan: 'CREATOR', startNow: true }, 'owner@example.com'),
    ).rejects.toMatchObject({ code: 'conflict' });

    // A failed renewal keeps the plan through the grace period.
    await deliver(send('invoice.payment_failed', { id: 'in_2', customer }));
    overview = await billing.overview(ctx);
    expect(overview).toMatchObject({ status: 'PAST_DUE', effectivePlan: 'STUDIO' });
    expect(overview.graceEndsAt).not.toBeNull();
  });

  it('pauses AI on a dispute without touching studio data', async () => {
    const ctx = await studio();
    const orgId = ctx.org.id;
    await billing.checkout(
      ctx,
      { kind: 'credits', pack: 'credits_3000', startNow: true },
      'owner@example.com',
    );
    const customer = `cus_${orgId.slice(-12)}`;
    await deliver(
      send('checkout.session.completed', {
        id: `cs_${uuidv7()}`,
        mode: 'payment',
        payment_status: 'paid',
        customer,
        currency: 'usd',
        amount_total: 2700,
        payment_intent: 'pi_dispute',
        metadata: { item: 'credits_3000' },
      }),
    );
    await deliver(
      send('charge.dispute.created', { id: 'dp_1', customer, payment_intent: 'pi_dispute' }),
    );
    const overview = await billing.overview(ctx);
    expect(overview.frozen).toBe(true);
    expect(overview.balances.purchased).toBe(0);
    await expect(
      withTenant(db, orgId, (tx) =>
        credits.reserve(tx, orgId, { purpose: 'conversation', refId: 'x' }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(await db.organization.findUnique({ where: { id: orgId } })).not.toBeNull();
  });

  it('ignores live events on a test server and unknown customers', async () => {
    expect(await deliver(send('invoice.paid', { customer: 'cus_x' }, true))).toEqual({
      status: 'ignored',
    });
    expect(await deliver(send('invoice.paid', { customer: 'cus_nobody' }))).toEqual({
      status: 'ignored',
    });
  });

  it('redeems a beta code once per studio and never past its uses', async () => {
    const ctx = await studio();
    const admin = ctx.membership.userId;
    const code = `BETA-${uuidv7().slice(-8).toUpperCase()}`;
    await db.betaCode.create({
      data: {
        id: uuidv7(),
        codeHash: hashBetaCode(code),
        prefix: code.slice(0, 6),
        label: 'Test cohort',
        credits: 500,
        maxUses: 1,
        createdById: admin,
      },
    });
    const result = await billing.redeemCode(ctx, code.toLowerCase().replace('-', ' '));
    expect(result).toMatchObject({ kind: 'credits', credits: 500 });
    expect((await balance(ctx.org.id)).PROMO).toBe(500);
    await expect(billing.redeemCode(ctx, code)).rejects.toMatchObject({ code: 'not_found' });
    const other = await studio();
    await expect(billing.redeemCode(other, code)).rejects.toMatchObject({ code: 'not_found' });
    await expect(billing.redeemCode(other, 'WRONG-CODE')).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('sells a plan gift that another studio redeems once, and revokes unredeemed gifts on refund', async () => {
    const buyer = await studio();
    const { url } = await billing.giftCheckout(
      buyer,
      { kind: 'plan', plan: 'STUDIO', months: 3, message: 'Good luck with the launch' },
      'owner@example.com',
    );
    expect(url).toContain('checkout.stripe.com');
    // Not usable until Stripe says it was paid.
    expect(await billing.gifts(buyer)).toHaveLength(0);
    const pending = await db.giftCode.findFirstOrThrow({ where: { buyerOrgId: buyer.org.id } });
    expect(pending.amountCents).toBe(39 * 3 * 100);

    const customer = `cus_${buyer.org.id.slice(-12)}`;
    const session = (amount: number, giftId: string, intent: string) => ({
      id: `cs_${uuidv7()}`,
      mode: 'payment',
      payment_status: 'paid',
      customer,
      currency: 'usd',
      amount_total: amount,
      payment_intent: intent,
      metadata: { org_id: buyer.org.id, item: `gift:${giftId}` },
    });
    // A wrong amount never makes the code usable.
    expect(
      await deliver(send('checkout.session.completed', session(100, pending.id, 'pi_bad'))),
    ).toEqual({ status: 'needs_review' });
    expect(
      await deliver(
        send(
          'checkout.session.completed',
          session(11_700, pending.id, `pi_g_${pending.id.slice(-8)}`),
        ),
      ),
    ).toEqual({ status: 'processed' });
    const [gift] = await billing.gifts(buyer);
    expect(gift).toMatchObject({ status: 'PAID', plan: 'STUDIO', months: 3 });
    expect(gift?.code).toMatch(/^GIFT-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    const friend = await studio();
    const result = await billing.redeemCode(friend, gift?.code?.toLowerCase() ?? '');
    expect(result).toMatchObject({ kind: 'plan', plan: 'STUDIO' });
    const overview = await billing.overview(friend);
    expect(overview.effectivePlan).toBe('STUDIO');
    expect(overview.comp).toMatchObject({ plan: 'STUDIO', source: 'Gift from Billing test' });
    expect(overview.balances.monthly).toBe(3_000);
    expect(overview.nextPayment).toBeNull();
    await expect(billing.redeemCode(await studio(), gift?.code ?? '')).rejects.toMatchObject({
      code: 'not_found',
    });

    // A credits gift refunded before anyone redeems it stops working.
    await billing.giftCheckout(buyer, { kind: 'credits', pack: 'credits_1000' }, 'o@example.com');
    const second = await db.giftCode.findFirstOrThrow({
      where: { buyerOrgId: buyer.org.id, status: 'PENDING', kind: 'CREDITS' },
    });
    const intent = `pi_g2_${second.id.slice(-8)}`;
    await deliver(send('checkout.session.completed', session(1_000, second.id, intent)));
    await deliver(
      send('charge.refunded', { id: `ch_${uuidv7()}`, customer, payment_intent: intent }),
    );
    expect((await db.giftCode.findUniqueOrThrow({ where: { id: second.id } })).status).toBe(
      'REVOKED',
    );
  });

  it('says payments are off without Stripe', async () => {
    const off = new BillingService(db, new AuditLogService(db), allowAll, credits, {
      stripe: null,
      webhookSecret: null,
      prices: {},
      appUrl: 'http://localhost:3000',
      metering: true,
      clock: () => now,
    });
    const ctx = await studio();
    const overview = await off.overview(ctx);
    expect(overview.payments).toEqual({ enabled: false, mode: null, portal: false });
    expect(overview.plans.every((plan) => !plan.purchasable)).toBe(true);
    await expect(
      off.checkout(ctx, { kind: 'credits', pack: 'credits_1000', startNow: true }, 'a@example.com'),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  it('sells no credit packs to a plan without shipLua AI, and does once it has it', async () => {
    const ctx = await studio();
    const overview = await real.overview(ctx);
    expect(overview.packs.length).toBeGreaterThan(0);
    expect(overview.packs.every((pack) => !pack.purchasable)).toBe(true);
    const before = calls.length;
    await expect(
      real.checkout(
        ctx,
        { kind: 'credits', pack: 'credits_1000', startNow: true },
        'a@example.com',
      ),
    ).rejects.toMatchObject({
      code: 'plan_limit_reached',
      message: expect.stringContaining('use your own AI key'),
    });
    expect(calls.length).toBe(before);

    // Beta testers keep shipLua AI on Individual, so packs are on sale again.
    const code = `BETA-${uuidv7().slice(-8).toUpperCase()}`;
    await db.betaCode.create({
      data: {
        id: uuidv7(),
        codeHash: hashBetaCode(code),
        prefix: code.slice(0, 6),
        label: 'Test cohort',
        credits: 500,
        maxUses: 1,
        createdById: ctx.membership.userId,
      },
    });
    await real.redeemCode(ctx, code);
    expect((await real.overview(ctx)).packs.every((pack) => pack.purchasable)).toBe(true);
  });

  it('leaves a credits gift unclaimed on a plan without shipLua AI', async () => {
    const buyer = await studio();
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const part = () =>
      Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
    const code = `GIFT${part()}${part()}`;
    const giftId = uuidv7();
    await db.giftCode.create({
      data: {
        id: giftId,
        code,
        kind: 'CREDITS',
        credits: 1000,
        amountCents: 1000,
        status: 'PAID',
        buyerOrgId: buyer.org.id,
        buyerUserId: buyer.membership.userId,
      },
    });
    const friend = await studio();
    await expect(real.redeemCode(friend, code)).rejects.toMatchObject({
      code: 'plan_limit_reached',
      message: expect.stringContaining('The code stays unused'),
    });
    expect(await db.giftCode.findUniqueOrThrow({ where: { id: giftId } })).toMatchObject({
      status: 'PAID',
      redeemedOrgId: null,
    });
    expect((await balance(friend.org.id)).PURCHASED).toBe(0);

    // A studio on a plan with shipLua AI can still redeem the same code.
    const pro = await studio();
    await withTenant(db, pro.org.id, (tx) =>
      tx.billingAccount.create({
        data: {
          orgId: pro.org.id,
          plan: 'CREATOR',
          status: 'ACTIVE',
          periodStart: now,
          periodEnd: new Date(now.getTime() + 30 * 86_400_000),
        },
      }),
    );
    expect(await real.redeemCode(pro, code)).toMatchObject({ kind: 'credits', credits: 1000 });
  });

  it('keeps purchased credits spendable after a downgrade, without reopening sales', async () => {
    const ctx = await studio();
    const orgId = ctx.org.id;
    expect(await withTenant(db, orgId, (tx) => realCredits.hostedModelAccess(tx, orgId))).toEqual({
      plan: 'FREE',
      tiers: [],
      unrestricted: false,
    });
    await withTenant(db, orgId, (tx) =>
      realCredits.grant(tx, orgId, {
        kind: 'PURCHASED',
        amount: 300,
        source: 'test:pack',
        expiresAt: new Date(now.getTime() + 365 * 86_400_000),
        reason: 'Bought on Pro',
        actorUserId: ctx.membership.userId,
      }),
    );
    expect(
      await withTenant(db, orgId, (tx) => realCredits.hostedModelAccess(tx, orgId)),
    ).toMatchObject({ plan: 'FREE', tiers: ['lite'] });
    expect(
      await withTenant(db, orgId, (tx) => realCredits.planModelAccess(tx, orgId)),
    ).toMatchObject({ tiers: [] });
    expect((await real.overview(ctx)).packs.every((pack) => !pack.purchasable)).toBe(true);
  });
});

describe('start-now purchase confirmation', () => {
  const sent: PurchaseConfirmation[] = [];
  const confirming = new BillingService(db, new AuditLogService(db), allowAll, credits, {
    stripe: fakeStripe,
    webhookSecret: SECRET,
    prices,
    appUrl: 'http://localhost:3000',
    metering: true,
    clock: () => now,
    confirmPurchase: (confirmation) => {
      sent.push(confirmation);
      return Promise.resolve();
    },
  });
  const post = ({ body, signature }: { body: string; signature: string }) =>
    confirming.handleWebhook(body, signature);

  it('confirms a paid credits checkout to the member who started it, once', async () => {
    const ctx = await studio();
    const orgId = ctx.org.id;
    await confirming.checkout(
      ctx,
      { kind: 'credits', pack: 'credits_1000', startNow: true },
      'owner@example.com',
    );
    const paid = {
      id: 'cs_test_1',
      object: 'checkout.session',
      mode: 'payment',
      payment_status: 'paid',
      customer: `cus_${orgId.slice(-12)}`,
      currency: 'usd',
      amount_total: 1000,
      payment_intent: `pi_${uuidv7().slice(-12)}`,
      metadata: { org_id: orgId, item: 'credits_1000', start_now_consent: 'start-now-2026-11-01' },
    };
    const event = send('checkout.session.completed', paid);
    expect(await post(event)).toEqual({ status: 'processed' });
    expect(await post(event)).toEqual({ status: 'duplicate' });
    const mine = sent.filter((confirmation) => confirmation.orgId === orgId);
    expect(mine).toEqual([
      expect.objectContaining({
        buyerUserId: ctx.membership.userId,
        kind: 'credits',
        label: '1,000 credits',
        amountUsd: 10,
        trial: false,
        consentVersion: 'start-now-2026-11-01',
      }),
    ]);
  });

  it('sends nothing for a checkout without the start-now field', async () => {
    const ctx = await studio();
    const orgId = ctx.org.id;
    await confirming.checkout(
      ctx,
      { kind: 'credits', pack: 'credits_1000', startNow: true },
      'owner@example.com',
    );
    await post(
      send('checkout.session.completed', {
        id: `cs_${uuidv7()}`,
        object: 'checkout.session',
        mode: 'payment',
        payment_status: 'paid',
        customer: `cus_${orgId.slice(-12)}`,
        currency: 'usd',
        amount_total: 1000,
        payment_intent: `pi_${uuidv7().slice(-12)}`,
        metadata: { org_id: orgId, item: 'credits_1000' },
      }),
    );
    expect(sent.some((confirmation) => confirmation.orgId === orgId)).toBe(false);
  });
});
