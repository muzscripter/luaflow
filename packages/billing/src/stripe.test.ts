import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@luaflow/contracts';
import { StripeHttp } from './stripe.js';

describe('StripeHttp errors', () => {
  it('maps invalid price requests to a checkout-setup message', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      Response.json(
        {
          error: {
            type: 'invalid_request_error',
            code: 'resource_missing',
            param: 'line_items[0][price]',
            message: 'No such price: price_secret',
          },
        },
        { status: 400 },
      ),
    );
    const stripe = new StripeHttp(`sk_test_${'x'.repeat(24)}`, fetchImpl);
    await expect(
      stripe.createCheckoutSession({
        mode: 'subscription',
        customer: 'cus_x',
        price: 'price_bad',
        orgId: 'org',
        item: 'CREATOR',
        successUrl: 'https://example.com/ok',
        cancelUrl: 'https://example.com/cancel',
        idempotencyKey: 'k1',
      }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('provider_unavailable');
      expect((error as AppError).message).toMatch(/plan pricing is not configured/i);
      expect((error as AppError).message).not.toMatch(/price_secret|No such price/);
      return true;
    });
  });

  it('maps generic invalid_request_error without leaking Stripe detail', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { error: { type: 'invalid_request_error', message: 'secret account detail' } },
          { status: 400 },
        ),
      );
    const stripe = new StripeHttp(`sk_test_${'x'.repeat(24)}`, fetchImpl);
    await expect(
      stripe.createPortalSession({ customer: 'cus_x', returnUrl: 'https://example.com' }),
    ).rejects.toSatisfy((error: unknown) => {
      expect((error as AppError).message).toMatch(/could not start|try again/i);
      expect((error as AppError).message).not.toMatch(/secret account/);
      return true;
    });
  });
});

describe('StripeHttp logging and customers', () => {
  const key = `sk_test_${'x'.repeat(24)}`;
  const failing = (error: Record<string, string>, status = 400) =>
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ error }, { status, headers: { 'request-id': 'req_123' } }),
      );

  it('logs type, code, param and request id, never Stripe’s message', async () => {
    const warn = vi.fn();
    const fetchImpl = failing({
      type: 'invalid_request_error',
      code: 'parameter_missing',
      param: 'email',
      message: 'Secret detail about cus_private',
    });
    const stripe = new StripeHttp(key, fetchImpl, { warn });
    await expect(
      stripe.createCustomer({ orgId: 'org', name: 'Studio', email: 'a@b.c' }),
    ).rejects.toBeInstanceOf(AppError);
    expect(warn).toHaveBeenCalledTimes(1);
    const [fields] = warn.mock.calls[0] as [Record<string, unknown>];
    expect(fields).toEqual({
      stripe: {
        status: 400,
        type: 'invalid_request_error',
        code: 'parameter_missing',
        param: 'email',
        requestId: 'req_123',
      },
      path: 'customers',
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('cus_private');
  });

  it('says plainly when the Stripe account needs a business name', async () => {
    const fetchImpl = failing({
      type: 'invalid_request_error',
      message: 'In order to use Checkout, you must set an account or business name.',
    });
    const stripe = new StripeHttp(key, fetchImpl);
    const error = (await stripe
      .createPortalSession({ customer: 'cus_x', returnUrl: 'https://example.com' })
      .catch((caught: unknown) => caught)) as AppError;
    expect(error.message).toMatch(/needs a business name/);
    expect(error.message).not.toMatch(/In order to use Checkout/);
  });

  it('reports a missing or deleted customer so it can be recreated', async () => {
    const missing = new StripeHttp(
      key,
      failing({ type: 'invalid_request_error', code: 'resource_missing', param: 'id' }, 404),
    );
    await expect(missing.customerExists('cus_gone')).resolves.toBe(false);
    const deleted = new StripeHttp(
      key,
      vi.fn().mockResolvedValue(Response.json({ id: 'cus_x', deleted: true })),
    );
    await expect(deleted.customerExists('cus_x')).resolves.toBe(false);
    const live = new StripeHttp(key, vi.fn().mockResolvedValue(Response.json({ id: 'cus_x' })));
    await expect(live.customerExists('cus_x')).resolves.toBe(true);
  });

  it('uses a fresh idempotency key when replacing a customer', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ id: 'cus_new' }));
    await new StripeHttp(key, fetchImpl).createCustomer({
      orgId: 'org',
      name: 'S',
      email: 'a@b.c',
      attempt: '42',
    });
    const init = fetchImpl.mock.calls[0]?.[1] as { headers: Record<string, string> };
    expect(init.headers['idempotency-key']).toBe('customer-org-42');
  });
});

describe('StripeHttp inline prices', () => {
  it('tags gift checkout products with the SaaS business-use tax code', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(Response.json({ id: 'cs_1', url: 'https://checkout.stripe.com/x' }));
    await new StripeHttp(`sk_test_${'x'.repeat(24)}`, fetchImpl).createCheckoutSession({
      mode: 'payment',
      customer: 'cus_x',
      price: { amountCents: 1500, name: 'Gift' },
      orgId: 'org',
      item: 'gift:1',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
      idempotencyKey: 'k',
    });
    const init = fetchImpl.mock.calls[0]?.[1] as { body: string };
    const body = new URLSearchParams(init.body);
    expect(body.get('line_items[0][price_data][product_data][tax_code]')).toBe('txcd_10103001');
  });
});
