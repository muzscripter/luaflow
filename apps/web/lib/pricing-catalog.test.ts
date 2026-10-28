import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadPricingCatalog } from './pricing-catalog';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('server pricing catalog', () => {
  it('uses the private API while production browser requests stay same-origin', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('API_INTERNAL_URL', 'luaflow-api:10000');
    vi.stubEnv('NEXT_PUBLIC_API_ORIGIN', 'http://localhost:4000');
    const catalog = { plans: [], demoEnabled: false };
    const fetch = vi.fn().mockResolvedValue(Response.json(catalog));
    vi.stubGlobal('fetch', fetch);

    expect(await loadPricingCatalog()).toEqual(catalog);
    expect(fetch).toHaveBeenCalledWith('http://luaflow-api:10000/v1/billing/catalog', {
      next: { revalidate: 300 },
      headers: { Accept: 'application/json' },
    });
  });

  it('returns unavailable when production has no API address', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('API_INTERNAL_URL', '');
    vi.stubEnv('NEXT_PUBLIC_API_ORIGIN', '');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);

    expect(await loadPricingCatalog()).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
