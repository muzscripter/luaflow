import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '@luaflow/contracts';

/**
 * The few Stripe calls shipLua makes, over plain HTTPS (no SDK). Keys never leave the server
 * and are never logged; error messages carry Stripe's error type, not the request.
 */
export interface StripePort {
  readonly mode: 'test' | 'live';
  /** `attempt` makes a fresh idempotency key, to replace a customer Stripe no longer has. */
  createCustomer(input: {
    orgId: string;
    name: string;
    email: string;
    attempt?: string;
  }): Promise<{ id: string }>;
  /** False when Stripe has no such customer (deleted, or made in the other mode). */
  customerExists?(customer: string): Promise<boolean>;
  createCheckoutSession(input: CheckoutSessionInput): Promise<{ id: string; url: string }>;
  createPortalSession(input: { customer: string; returnUrl: string }): Promise<{ url: string }>;
  /** Ends a subscription now, or at the end of the paid period. */
  cancelSubscription(input: {
    subscription: string;
    atPeriodEnd: boolean;
    idempotencyKey: string;
  }): Promise<{ status: string; cancelAtPeriodEnd: boolean }>;
  /** Switches the subscription's price. The local plan updates when Stripe's webhook arrives. */
  changeSubscriptionPlan(input: {
    subscription: string;
    price: string;
    idempotencyKey: string;
  }): Promise<{ status: string }>;
  /** The customer's most recent payments, newest first. */
  listPayments(customer: string): Promise<StripePayment[]>;
  /** The customer's saved cards, the default one first. */
  listCards(customer: string): Promise<StripeCard[]>;
  /** Refunds all of a payment (amount null) or part of it, in cents. */
  createRefund(input: {
    paymentIntent: string;
    amount: number | null;
    orgId: string;
    idempotencyKey: string;
  }): Promise<{ id: string; amount: number; status: string }>;
}

export interface StripePayment {
  /** The payment intent id. */
  id: string;
  customer: string | null;
  /** Cents actually received. */
  amount: number;
  /** Cents already refunded. */
  refunded: number;
  currency: string;
  status: string;
  description: string | null;
  created: Date;
}

export interface StripeCard {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  isDefault: boolean;
}

export interface CheckoutSessionInput {
  mode: 'subscription' | 'payment';
  customer: string;
  /** A Stripe Price id, or an inline one-time amount for things without a Price (gifts). */
  price: string | { amountCents: number; name: string };
  orgId: string;
  /** What the session sells, echoed back on the webhook: a plan id or a credit pack id. */
  item: string;
  successUrl: string;
  cancelUrl: string;
  trialDays?: number;
  /** Version of the "start now" wording the buyer accepted, kept on the Checkout Session. */
  startNowConsent?: string;
  idempotencyKey: string;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const API = 'https://api.stripe.com/v1';
/** Stripe tax code for software as a service, business use. */
export const SAAS_BUSINESS_TAX_CODE = 'txcd_10103001';

export class StripeHttp implements StripePort {
  readonly mode: 'test' | 'live';

  constructor(
    private readonly secretKey: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly logger: StripeLogger | null = null,
  ) {
    this.mode = /^(sk|rk)_live_/.test(secretKey) ? 'live' : 'test';
  }

  async createCustomer(input: { orgId: string; name: string; email: string; attempt?: string }) {
    return this.post<{ id: string }>(
      '/customers',
      { name: input.name, email: input.email, 'metadata[org_id]': input.orgId },
      input.attempt ? `customer-${input.orgId}-${input.attempt}` : `customer-${input.orgId}`,
    );
  }

  async customerExists(customer: string): Promise<boolean> {
    try {
      const found = await this.request<{ deleted?: boolean }>(
        'GET',
        `/customers/${encodeURIComponent(customer)}`,
      );
      return found.deleted !== true;
    } catch (error) {
      if (error instanceof StripeRequestError && error.stripe.code === 'resource_missing') {
        return false;
      }
      throw error;
    }
  }

  async createCheckoutSession(input: CheckoutSessionInput) {
    const form: Record<string, string> = {
      mode: input.mode,
      customer: input.customer,
      'line_items[0][quantity]': '1',
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      client_reference_id: input.orgId,
      'metadata[org_id]': input.orgId,
      'metadata[item]': input.item,
      allow_promotion_codes: 'false',
    };
    if (input.startNowConsent) form['metadata[start_now_consent]'] = input.startNowConsent;
    if (typeof input.price === 'string') {
      form['line_items[0][price]'] = input.price;
    } else {
      form['line_items[0][price_data][currency]'] = 'usd';
      form['line_items[0][price_data][unit_amount]'] = String(input.price.amountCents);
      form['line_items[0][price_data][product_data][name]'] = input.price.name;
      // Managed Payments needs a tax code on inline products: SaaS, business use.
      form['line_items[0][price_data][product_data][tax_code]'] = SAAS_BUSINESS_TAX_CODE;
    }
    if (input.mode === 'subscription') {
      form['subscription_data[metadata][org_id]'] = input.orgId;
      form['subscription_data[metadata][plan]'] = input.item;
      if (input.trialDays) {
        form['subscription_data[trial_period_days]'] = String(input.trialDays);
        // A trial without a card would let one person start endless trials.
        form.payment_method_collection = 'always';
      }
    } else {
      form['payment_intent_data[metadata][org_id]'] = input.orgId;
      form['payment_intent_data[metadata][item]'] = input.item;
    }
    const session = await this.post<{ id: string; url: string | null }>(
      '/checkout/sessions',
      form,
      input.idempotencyKey,
    );
    if (!session.url) {
      throw new AppError('provider_unavailable', 'Stripe did not return a checkout page.');
    }
    return { id: session.id, url: session.url };
  }

  async createPortalSession(input: { customer: string; returnUrl: string }) {
    return this.post<{ url: string }>('/billing_portal/sessions', {
      customer: input.customer,
      return_url: input.returnUrl,
    });
  }

  async cancelSubscription(input: {
    subscription: string;
    atPeriodEnd: boolean;
    idempotencyKey: string;
  }) {
    const path = `/subscriptions/${encodeURIComponent(input.subscription)}`;
    const result = input.atPeriodEnd
      ? await this.post<{ status: string; cancel_at_period_end: boolean }>(
          path,
          { cancel_at_period_end: 'true' },
          input.idempotencyKey,
        )
      : await this.request<{ status: string; cancel_at_period_end: boolean }>('DELETE', path);
    return { status: result.status, cancelAtPeriodEnd: result.cancel_at_period_end };
  }

  async changeSubscriptionPlan(input: {
    subscription: string;
    price: string;
    idempotencyKey: string;
  }) {
    const id = encodeURIComponent(input.subscription);
    const current = await this.request<{ items?: { data?: { id: string }[] } }>(
      'GET',
      `/subscriptions/${id}`,
    );
    const itemId = current.items?.data?.[0]?.id;
    if (!itemId) {
      throw new AppError('conflict', 'This subscription has no item to change.');
    }
    const updated = await this.post<{ status: string }>(
      `/subscriptions/${id}`,
      {
        'items[0][id]': itemId,
        'items[0][price]': input.price,
        proration_behavior: 'create_prorations',
      },
      input.idempotencyKey,
    );
    return { status: updated.status };
  }

  async listPayments(customer: string): Promise<StripePayment[]> {
    const query = new URLSearchParams({ customer, limit: '20' });
    query.append('expand[]', 'data.latest_charge');
    const page = await this.request<{ data: RawPaymentIntent[] }>(
      'GET',
      `/payment_intents?${query.toString()}`,
    );
    return page.data.map((intent) => ({
      id: intent.id,
      customer: intent.customer,
      amount: intent.amount_received,
      refunded:
        typeof intent.latest_charge === 'object' && intent.latest_charge
          ? intent.latest_charge.amount_refunded
          : 0,
      currency: intent.currency,
      status: intent.status,
      description: intent.description,
      created: new Date(intent.created * 1000),
    }));
  }

  async listCards(customer: string): Promise<StripeCard[]> {
    const id = encodeURIComponent(customer);
    const [owner, page] = await Promise.all([
      this.request<{ invoice_settings?: { default_payment_method?: string | null } }>(
        'GET',
        `/customers/${id}`,
      ),
      this.request<{ data: RawCard[] }>(
        'GET',
        `/customers/${id}/payment_methods?type=card&limit=5`,
      ),
    ]);
    const defaultId = owner.invoice_settings?.default_payment_method ?? null;
    return page.data
      .filter((method) => method.card)
      .map((method, index) => ({
        id: method.id,
        brand: method.card?.brand ?? 'card',
        last4: method.card?.last4 ?? '????',
        expMonth: method.card?.exp_month ?? 0,
        expYear: method.card?.exp_year ?? 0,
        // With no default set, Stripe charges the newest card, which it lists first.
        isDefault: defaultId ? method.id === defaultId : index === 0,
      }))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  }

  async createRefund(input: {
    paymentIntent: string;
    amount: number | null;
    orgId: string;
    idempotencyKey: string;
  }) {
    const form: Record<string, string> = {
      payment_intent: input.paymentIntent,
      reason: 'requested_by_customer',
      'metadata[org_id]': input.orgId,
    };
    if (input.amount !== null) form.amount = String(input.amount);
    return this.post<{ id: string; amount: number; status: string }>(
      '/refunds',
      form,
      input.idempotencyKey,
    );
  }

  private async post<T>(
    path: string,
    form: Record<string, string>,
    idempotencyKey?: string,
  ): Promise<T> {
    return this.request<T>('POST', path, form, idempotencyKey);
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    form?: Record<string, string>,
    idempotencyKey?: string,
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${API}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${this.secretKey}`,
          ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
          ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
        },
        ...(form ? { body: new URLSearchParams(form).toString() } : {}),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new AppError(
        'provider_unavailable',
        'Stripe could not be reached. Try again in a minute.',
      );
    }
    const body = (await response.json().catch(() => null)) as
      | (T & {
          error?: { type?: string; code?: string; message?: string; param?: string };
        })
      | null;
    if (!response.ok || !body) {
      const error = body?.error;
      const detail = {
        status: response.status,
        type: error?.type ?? null,
        code: error?.code ?? null,
        param: error?.param ?? null,
        requestId: response.headers.get('request-id'),
      };
      // Type, code, param and request id only: Stripe's message can name customers or accounts.
      this.logger?.warn(
        { stripe: detail, path: path.split('/')[1] ?? '' },
        'Stripe request failed',
      );
      throw new StripeRequestError(stripeClientMessage(error, response.status), detail);
    }
    return body;
  }
}

export interface StripeLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/** A Stripe API error, with only what is safe to log and branch on. */
export class StripeRequestError extends AppError {
  constructor(
    message: string,
    readonly stripe: {
      status: number;
      type: string | null;
      code: string | null;
      param: string | null;
      requestId: string | null;
    },
  ) {
    super('provider_unavailable', message);
  }
}

/** Safe message for members. Never echoes Stripe's raw text (may include ids or account detail). */
export function stripeClientMessage(
  error: { type?: string; code?: string; param?: string; message?: string } | undefined,
  status: number,
): string {
  const code = error?.code ?? '';
  const param = error?.param ?? '';
  const type = error?.type ?? '';
  // Read, never shown: Checkout refuses to start until the Stripe account has a public name.
  if (/account or business name|business name/i.test(error?.message ?? '')) {
    return 'Payments are not fully set up yet: the Stripe account needs a business name. Contact support.';
  }
  if (code === 'resource_missing' && param === 'customer') {
    return 'Your billing details were out of date. Try again.';
  }
  if (
    code === 'resource_missing' ||
    code === 'resource_already_exists' ||
    param.includes('price') ||
    param.includes('line_items')
  ) {
    return 'Checkout is unavailable because plan pricing is not configured correctly. Try again later or contact support.';
  }
  if (code === 'amount_too_small' || code === 'amount_too_large') {
    return 'That amount cannot be charged. Pick another plan or credit pack.';
  }
  if (type === 'card_error' || code.startsWith('card_')) {
    return 'The card was declined. Try another card or update it in Manage payment.';
  }
  if (type === 'invalid_request_error') {
    return 'Checkout could not start. Payments may still be finishing setup — try again shortly.';
  }
  if (status === 401 || status === 403) {
    return 'Payments are not available on this server right now.';
  }
  return 'Stripe could not complete that request. Try again in a minute.';
}

interface RawCard {
  id: string;
  card?: { brand: string; last4: string; exp_month: number; exp_year: number };
}

interface RawPaymentIntent {
  id: string;
  customer: string | null;
  amount_received: number;
  currency: string;
  status: string;
  description: string | null;
  created: number;
  latest_charge: string | { amount_refunded: number } | null;
}

// ───────────────────────────── Webhooks ─────────────────────────────

export interface StripeEvent {
  id: string;
  type: string;
  livemode: boolean;
  created: number;
  data: { object: Record<string, unknown> };
}

/** Default tolerance Stripe's own libraries use for replayed signatures. */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

/**
 * Checks a Stripe-Signature header over the exact raw request body and returns the event.
 * Throws AppError('forbidden') on any mismatch; never trusts the body before this passes.
 */
export function verifyStripeWebhook(
  rawBody: string,
  header: string | undefined,
  secret: string,
  now: Date = new Date(),
  toleranceSeconds = WEBHOOK_TOLERANCE_SECONDS,
): StripeEvent {
  const refuse = (): never => {
    throw new AppError('forbidden', 'Webhook signature did not verify.');
  };
  if (!header) return refuse();
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [key, value] = part.split('=', 2);
    if (key === 't' && value) timestamp = Number(value);
    if (key === 'v1' && value) signatures.push(value);
  }
  if (timestamp === null || !Number.isFinite(timestamp) || signatures.length === 0) return refuse();
  if (Math.abs(now.getTime() / 1000 - timestamp) > toleranceSeconds) return refuse();
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();
  const matched = signatures.some((signature) => {
    const given = Buffer.from(signature, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  if (!matched) return refuse();
  let event: StripeEvent;
  try {
    event = JSON.parse(rawBody) as StripeEvent;
  } catch {
    return refuse();
  }
  if (typeof event.id !== 'string' || typeof event.type !== 'string' || !event.data?.object) {
    return refuse();
  }
  return event;
}

/** Builds a valid signature header; for tests and the local webhook simulator only. */
export function signStripePayload(rawBody: string, secret: string, at: Date = new Date()): string {
  const timestamp = Math.floor(at.getTime() / 1000);
  const signature = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return `t=${timestamp},v1=${signature}`;
}
