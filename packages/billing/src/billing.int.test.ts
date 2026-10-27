import { AuditLogService } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant, type Organization } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { BillingService, hashBetaCode, type BillingMemberContext } from './billing.service.js';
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
  listPayments: () => Promise.resolve([]),
  createRefund: () => Promise.reject(new Error('not used here')),
};
const prices = {
  CREATOR: 'price_creator',
  STUDIO: 'price_studio',
  STUDIO_PRO: 'price_pro',
  credits_1000: 'price_c1000',
  credits_3000: 'price_c3000',
};
const credits = new CreditsService(db, { clock: () => now });
const allowAll = { assertAllowed: () => Promise.resolve() };
const billing = new BillingService(db, new AuditLogService(db), allowAll, credits, {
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
  it('grants purchased credits once, only from the verified webhook, and revokes on refund', async () => {
    const ctx = await studio();
    const orgId = ctx.org.id;
    const { url } = await billing.checkout(
      ctx,
      { kind: 'credits', pack: 'credits_1000' },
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
    await billing.checkout(ctx, { kind: 'plan', plan: 'STUDIO' }, 'owner@example.com');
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
      billing.checkout(ctx, { kind: 'plan', plan: 'CREATOR' }, 'owner@example.com'),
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
    await billing.checkout(ctx, { kind: 'credits', pack: 'credits_3000' }, 'owner@example.com');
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
    expect(result.credits).toBe(500);
    expect((await balance(ctx.org.id)).PROMO).toBe(500);
    await expect(billing.redeemCode(ctx, code)).rejects.toMatchObject({ code: 'not_found' });
    const other = await studio();
    await expect(billing.redeemCode(other, code)).rejects.toMatchObject({ code: 'not_found' });
    await expect(billing.redeemCode(other, 'WRONG-CODE')).rejects.toMatchObject({
      code: 'not_found',
    });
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
      off.checkout(ctx, { kind: 'credits', pack: 'credits_1000' }, 'a@example.com'),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});
