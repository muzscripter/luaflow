import { buildPublicCatalog } from '@luaflow/billing/public-catalog';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { fallbackPricingCatalog, loadPricingCatalog } from './pricing-catalog';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('server pricing catalog', () => {
  it('derives the offline fallback from the billing public catalog', () => {
    expect(fallbackPricingCatalog()).toEqual(buildPublicCatalog());
  });

  it('uses backend-configured branded names in the public catalog', () => {
    vi.stubEnv(
      'PLAN_POLICY_V1',
      JSON.stringify({
        FREE: { name: 'shipLua Starter', modelName: 'shipLua Swift', messagesPerMonth: 12 },
        CREATOR: { name: 'shipLua Maker' },
      }),
    );
    const catalog = fallbackPricingCatalog();
    expect(catalog.plans.find((plan) => plan.id === 'FREE')?.name).toBe('shipLua Starter');
    expect(catalog.plans.find((plan) => plan.id === 'CREATOR')?.name).toBe('shipLua Maker');
    expect(catalog.plans[0]?.highlights).toContain('Up to 12 AI messages a month on shipLua Swift');
  });

  it('uses the private API while production browser requests stay same-origin', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('API_INTERNAL_URL', 'luaflow-api:10000');
    vi.stubEnv('NEXT_PUBLIC_API_ORIGIN', 'http://localhost:4000');
    const catalog = fallbackPricingCatalog();
    catalog.plans[1] = { ...catalog.plans[1]!, purchasable: true };
    const fetch = vi.fn().mockResolvedValue(Response.json(catalog));
    vi.stubGlobal('fetch', fetch);

    expect(await loadPricingCatalog()).toEqual(catalog);
    expect(fetch).toHaveBeenCalledWith('http://luaflow-api:10000/v1/billing/catalog', {
      next: { revalidate: 60 },
      headers: { Accept: 'application/json' },
    });
  });

  it('falls back to the billing catalog when production has no API address', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('API_INTERNAL_URL', '');
    vi.stubEnv('NEXT_PUBLIC_API_ORIGIN', '');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);

    const catalog = await loadPricingCatalog();
    expect(fetch).not.toHaveBeenCalled();
    expect(catalog).toEqual(buildPublicCatalog());
    expect(catalog.plans.every((plan) => plan.purchasable === false)).toBe(true);
    expect(catalog.earlyAccess).toBe(true);
  });

  it('falls back when the API is unreachable or returns a bad body', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('API_INTERNAL_URL', 'luaflow-api:4000');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    const fromError = await loadPricingCatalog();
    expect(fromError.plans[0]?.name).toBe('Free');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ plans: [] })));
    const fromEmpty = await loadPricingCatalog();
    expect(fromEmpty.plans).toHaveLength(4);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 502 })));
    const fromBadStatus = await loadPricingCatalog();
    expect(fromBadStatus.packs).toHaveLength(2);
  });
});
