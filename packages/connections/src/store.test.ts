import { describe, expect, it } from 'vitest';
import { parseStorePage, RobloxHttpAdapter } from './roblox-http.js';

function adapterWith(pages: Record<string, unknown>[], seen: string[]) {
  let call = 0;
  const fetchImpl = ((url: string | URL, init?: RequestInit) => {
    seen.push(`${String(url)} ${JSON.stringify(init?.headers ?? {})}`);
    const body = pages[call++] ?? { gamePasses: [], nextPageToken: null };
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  }) as typeof fetch;
  return new RobloxHttpAdapter({
    clientId: 'c',
    clientSecret: 's',
    redirectUri: 'http://localhost/cb',
    baseUrl: 'https://roblox.test',
    fetch: fetchImpl,
  });
}

describe('store lists', () => {
  it('reads the documented game pass list and follows the page token', async () => {
    const seen: string[] = [];
    const adapter = adapterWith(
      [
        {
          gamePasses: [
            {
              gamePassId: 99887766,
              name: 'VIP',
              isForSale: true,
              iconAssetId: 123,
              updatedTimestamp: '2026-10-01T10:00:00Z',
              priceInformation: { defaultPriceInRobux: 399, enabledFeatures: [] },
              isManagedPricingEnabled: false,
            },
          ],
          nextPageToken: 'next-1',
        },
        { gamePasses: [{ gamePassId: 5, name: 'Radio', isForSale: false }], nextPageToken: null },
      ],
      seen,
    );
    const page = await adapter.listGamePasses({ kind: 'oauth', accessToken: 'at' }, '42');
    expect(page.truncated).toBe(false);
    expect(page.items).toEqual([
      {
        id: '99887766',
        name: 'VIP',
        priceInRobux: 399,
        isForSale: true,
        managedPricing: false,
        iconAssetId: '123',
        updatedAt: '2026-10-01T10:00:00.000Z',
      },
      {
        id: '5',
        name: 'Radio',
        priceInRobux: null,
        isForSale: false,
        managedPricing: false,
        iconAssetId: null,
        updatedAt: null,
      },
    ]);
    expect(seen[0]).toContain(
      'https://roblox.test/game-passes/v1/universes/42/game-passes/creator?pageSize=50',
    );
    expect(seen[0]).toContain('Bearer at');
    expect(seen[1]).toContain('pageToken=next-1');
  });

  it('uses the developer product path, id and icon fields', async () => {
    const seen: string[] = [];
    const adapter = adapterWith(
      [
        {
          developerProducts: [
            {
              productId: 1180042,
              name: '100 Coins',
              iconImageAssetId: 77,
              isForSale: true,
              priceInformation: { defaultPriceInRobux: 25, enabledFeatures: [] },
            },
          ],
          nextPageToken: null,
        },
      ],
      seen,
    );
    const page = await adapter.listDeveloperProducts({ kind: 'api_key', apiKey: 'k' }, '42');
    expect(page.items[0]).toMatchObject({ id: '1180042', iconAssetId: '77', priceInRobux: 25 });
    expect(seen[0]).toContain('/developer-products/v2/universes/42/developer-products/creator');
    expect(seen[0]).toContain('"x-api-key":"k"');
  });

  it('stops after ten pages and says the list was cut', async () => {
    const pages = Array.from({ length: 12 }, (_, i) => ({
      gamePasses: [{ gamePassId: i + 1, name: `P${i}` }],
      nextPageToken: `t${i}`,
    }));
    const adapter = adapterWith(pages, []);
    const page = await adapter.listGamePasses({ kind: 'oauth', accessToken: 'at' }, '42');
    expect(page.items).toHaveLength(10);
    expect(page.truncated).toBe(true);
  });

  it('drops malformed rows and trims untrusted names', () => {
    const { items, nextPageToken } = parseStorePage(
      {
        gamePasses: [
          null,
          { gamePassId: 'abc', name: 'bad id' },
          { gamePassId: -1 },
          {
            gamePassId: '12',
            name: 'x'.repeat(500),
            priceInformation: { defaultPriceInRobux: -5 },
            updatedTimestamp: 'not a date',
          },
        ],
        nextPageToken: '',
      },
      'gamePasses',
      'gamePassId',
      'iconAssetId',
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.name).toHaveLength(100);
    expect(items[0]?.priceInRobux).toBeNull();
    expect(items[0]?.updatedAt).toBeNull();
    expect(nextPageToken).toBeNull();
    expect(parseStorePage('oops', 'gamePasses', 'gamePassId', 'iconAssetId').items).toEqual([]);
  });
});
