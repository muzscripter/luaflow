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
