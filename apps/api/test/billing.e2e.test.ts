import { signStripePayload, type StripePort } from '@luaflow/billing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

const WEBHOOK_SECRET = 'whsec_e2e_only_not_a_real_secret';
const fakeStripe: StripePort = {
  mode: 'test',
  createCustomer: ({ orgId }) => Promise.resolve({ id: `cus_${orgId.slice(-12)}` }),
  createCheckoutSession: () =>
    Promise.resolve({ id: 'cs_test_e2e', url: 'https://checkout.stripe.com/c/pay/cs_test_e2e' }),
  createPortalSession: () => Promise.resolve({ url: 'https://billing.stripe.com/p/session/e2e' }),
  cancelSubscription: () => Promise.reject(new Error('not used here')),
  changeSubscriptionPlan: () => Promise.reject(new Error('not used here')),
  listPayments: () => Promise.resolve([]),
  listCards: () =>
    Promise.resolve([
      { id: 'pm_1', brand: 'visa', last4: '4242', expMonth: 12, expYear: 2030, isDefault: true },
    ]),
  createRefund: () => Promise.reject(new Error('not used here')),
};

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp(
    {
      STRIPE_SECRET_KEY: `sk_test_${'e'.repeat(24)}`,
      STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
      STRIPE_PRICE_CREDITS_1000: 'price_c1000',
      BILLING_EMAILS: 'true',
    },
    { stripe: fakeStripe, jobs: null },
  );
});
afterAll(async () => {
  await t.close();
});

function webhook(body: string, signature?: string) {
  return t.http.inject({
    method: 'POST',
    url: '/v1/billing/stripe/webhook',
    // Stripe sends no Origin and no cookies.
    headers: {
      'content-type': 'application/json',
      ...(signature ? { 'stripe-signature': signature } : {}),
    },
    payload: body,
  });
}

describe('billing API', () => {
  it('shows balances, pays only after a signed webhook, and enforces the spend limit', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);

    const overview = await call(t, owner, 'GET', `/v1/orgs/${orgId}/billing`);
    expect(overview.statusCode, overview.body).toBe(200);
    expect(overview.json()).toMatchObject({
      plan: 'FREE',
      balances: { monthly: 200, total: 200 },
      payments: { enabled: true, mode: 'test' },
      canManage: true,
      freeAudit: { remaining: 2, granted: 2 },
      demo: false,
    });
    const catalog = await t.http.inject({ method: 'GET', url: '/v1/billing/catalog' });
    expect(catalog.statusCode, catalog.body).toBe(200);
    expect(catalog.json<{ freeAuditAllowance: number; earlyAccess: true }>()).toMatchObject({
      freeAuditAllowance: 2,
      earlyAccess: true,
    });
    expect(
      catalog.json<{ plans: { id: string; limits: { marketOpportunities: number } }[] }>().plans[0]
        ?.limits.marketOpportunities,
    ).toBe(3);

    const unverified = await call(t, owner, 'POST', `/v1/orgs/${orgId}/billing/checkout`, {
      kind: 'credits',
      pack: 'credits_1000',
      startNow: true,
    });
    expect(unverified.statusCode).toBe(403);
    await t.db.user.update({ where: { id: owner.userId }, data: { emailVerifiedAt: new Date() } });
    // Without the ticked "start now" box there is no checkout.
    const noConsent = await call(t, owner, 'POST', `/v1/orgs/${orgId}/billing/checkout`, {
      kind: 'credits',
      pack: 'credits_1000',
    });
    expect(noConsent.statusCode).toBe(400);
    const checkout = await call(t, owner, 'POST', `/v1/orgs/${orgId}/billing/checkout`, {
      kind: 'credits',
      pack: 'credits_1000',
      startNow: true,
    });
    expect(checkout.statusCode, checkout.body).toBe(201);
    const started = await t.db.auditLog.findFirstOrThrow({
      where: { orgId, action: 'billing.checkout_started' },
      orderBy: { createdAt: 'desc' },
    });
    expect(started.metadata).toMatchObject({ startNowConsent: 'start-now-2026-11-01' });
    expect(checkout.json<{ url: string }>().url).toContain('checkout.stripe.com');
    const cards = await call(t, owner, 'GET', `/v1/orgs/${orgId}/billing/payment-methods`);
    expect(cards.json()).toEqual({
      available: true,
      cards: [{ brand: 'visa', last4: '4242', expMonth: 12, expYear: 2030, isDefault: true }],
    });
    const gift = await call(t, owner, 'POST', `/v1/orgs/${orgId}/billing/gifts/checkout`, {
      kind: 'plan',
      plan: 'CREATOR',
      months: 1,
    });
    expect(gift.statusCode, gift.body).toBe(201);
    const badGift = await call(t, owner, 'POST', `/v1/orgs/${orgId}/billing/gifts/checkout`, {
      kind: 'plan',
      plan: 'FREE',
      months: 1,
    });
    expect(badGift.statusCode).toBe(400);
    const notForSale = await call(t, owner, 'POST', `/v1/orgs/${orgId}/billing/checkout`, {
      kind: 'plan',
      plan: 'STUDIO',
      startNow: true,
    });
    expect(notForSale.statusCode).toBe(409);

    const body = JSON.stringify({
      id: `evt_e2e_${orgId.slice(-8)}`,
      type: 'checkout.session.completed',
      livemode: false,
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: `cs_e2e_${orgId.slice(-8)}`,
          mode: 'payment',
          payment_status: 'paid',
          customer: `cus_${orgId.slice(-12)}`,
          currency: 'usd',
          amount_total: 1000,
          payment_intent: `pi_e2e_${orgId.slice(-8)}`,
          metadata: { item: 'credits_1000' },
        },
      },
    });
    expect((await webhook(body)).statusCode).toBe(403);
    expect((await webhook(body, signStripePayload(body, 'whsec_wrong'))).statusCode).toBe(403);
    const accepted = await webhook(body, signStripePayload(body, WEBHOOK_SECRET));
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect(accepted.json()).toEqual({ received: true, status: 'processed' });
    const again = await webhook(body, signStripePayload(body, WEBHOOK_SECRET));
    expect(again.json()).toEqual({ received: true, status: 'duplicate' });

    const failedBody = JSON.stringify({
      id: `evt_e2e_fail_${orgId.slice(-8)}`,
      type: 'invoice.payment_failed',
      livemode: false,
      created: Math.floor(Date.now() / 1000),
      data: { object: { id: 'in_e2e', customer: `cus_${orgId.slice(-12)}` } },
    });
    await webhook(failedBody, signStripePayload(failedBody, WEBHOOK_SECRET));
    const notice = t.mailer.sent.find((mail) => mail.kind === 'billing' && mail.to === owner.email);
    expect(notice?.subject).toContain('Payment failed');

    const after = await call(t, owner, 'GET', `/v1/orgs/${orgId}/billing`);
    expect(after.json()).toMatchObject({ balances: { purchased: 1000, total: 1200 } });
    const ledger = await call(t, owner, 'GET', `/v1/orgs/${orgId}/billing/ledger`);
    expect(ledger.json<{ items: { kind: string; amount: number }[] }>().items[0]).toMatchObject({
      kind: 'GRANT',
      amount: 1000,
    });

    // A zero spending limit stops new AI work on the server.
    const limited = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/billing/spend-limit`, {
      limit: 0,
    });
    expect(limited.statusCode, limited.body).toBe(204);
    const refused = await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
      text: 'What should we ship next?',
    });
    expect(refused.statusCode, refused.body).toBe(402);
    expect(refused.json()).toMatchObject({ error: { code: 'plan_limit_reached' } });
    // Nothing was left behind by the refused start.
    const conversations = await call(t, owner, 'GET', `/v1/orgs/${orgId}/conversations`);
    expect(conversations.json<{ items: unknown[] }>().items).toHaveLength(0);
  });

  it('keeps billing to owners and admins', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const outsider = await signup(t);
    const response = await call(t, outsider, 'GET', `/v1/orgs/${orgId}/billing`);
    expect(response.statusCode).toBe(404);
    for (const path of ['payment-methods', 'gifts']) {
      const other = await call(t, outsider, 'GET', `/v1/orgs/${orgId}/billing/${path}`);
      expect(other.statusCode).toBe(404);
    }
    await t.db.user.update({
      where: { id: outsider.userId },
      data: { emailVerifiedAt: new Date() },
    });
    const otherGift = await call(t, outsider, 'POST', `/v1/orgs/${orgId}/billing/gifts/checkout`, {
      kind: 'credits',
      pack: 'credits_1000',
    });
    expect(otherGift.statusCode).toBe(404);
    const otherDemo = await call(t, outsider, 'POST', `/v1/orgs/${orgId}/billing/demo`);
    expect(otherDemo.statusCode).toBe(404);
  });
});
