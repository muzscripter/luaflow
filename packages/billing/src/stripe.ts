import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '@luaflow/contracts';

/**
 * The few Stripe calls ShipLua makes, over plain HTTPS (no SDK). Keys never leave the server
 * and are never logged; error messages carry Stripe's error type, not the request.
 */
export interface StripePort {
  readonly mode: 'test' | 'live';
  createCustomer(input: { orgId: string; name: string; email: string }): Promise<{ id: string }>;
  createCheckoutSession(input: CheckoutSessionInput): Promise<{ id: string; url: string }>;
  createPortalSession(input: { customer: string; returnUrl: string }): Promise<{ url: string }>;
}

export interface CheckoutSessionInput {
  mode: 'subscription' | 'payment';
  customer: string;
  price: string;
  orgId: string;
  /** What the session sells, echoed back on the webhook: a plan id or a credit pack id. */
  item: string;
  successUrl: string;
  cancelUrl: string;
  trialDays?: number;
  idempotencyKey: string;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const API = 'https://api.stripe.com/v1';

export class StripeHttp implements StripePort {
  readonly mode: 'test' | 'live';

  constructor(
    private readonly secretKey: string,
    private readonly fetchImpl: FetchLike = fetch,
  ) {
    this.mode = /^(sk|rk)_live_/.test(secretKey) ? 'live' : 'test';
  }

  async createCustomer(input: { orgId: string; name: string; email: string }) {
    return this.post<{ id: string }>(
      '/customers',
      { name: input.name, email: input.email, 'metadata[org_id]': input.orgId },
      `customer-${input.orgId}`,
    );
  }

  async createCheckoutSession(input: CheckoutSessionInput) {
    const form: Record<string, string> = {
      mode: input.mode,
      customer: input.customer,
      'line_items[0][price]': input.price,
      'line_items[0][quantity]': '1',
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      client_reference_id: input.orgId,
      'metadata[org_id]': input.orgId,
      'metadata[item]': input.item,
      allow_promotion_codes: 'false',
    };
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

  private async post<T>(
    path: string,
    form: Record<string, string>,
    idempotencyKey?: string,
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${API}${path}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.secretKey}`,
          'content-type': 'application/x-www-form-urlencoded',
          ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
        },
        body: new URLSearchParams(form).toString(),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new AppError(
        'provider_unavailable',
        'Stripe could not be reached. Try again in a minute.',
      );
    }
    const body = (await response.json().catch(() => null)) as
      (T & { error?: { type?: string; message?: string } }) | null;
    if (!response.ok || !body) {
      const type = body?.error?.type ?? `http_${response.status}`;
      throw new AppError('provider_unavailable', `Stripe refused the request (${type}).`);
    }
    return body;
  }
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
