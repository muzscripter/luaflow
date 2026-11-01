import type { PriceBuyerGroupDto, SpenderTier } from '@luaflow/contracts';

/*
 * Groups a product's buyers for the price simulator: spender tier from lifetime Robux, platform
 * from the SDK's player context, a broad region from the country, and the most the buyer ever
 * paid for one item (rounded to 2 significant figures so groups stay few). No player keys leave.
 */

export function tierOf(lifetimeRobux: number): SpenderTier {
  if (lifetimeRobux >= 5000) return 'big';
  if (lifetimeRobux >= 500) return 'regular';
  return 'light';
}

export function platformOf(platform: string | null): PriceBuyerGroupDto['platform'] {
  switch (platform?.toLowerCase()) {
    case 'desktop':
    case 'pc':
      return 'desktop';
    case 'mobile':
    case 'tablet':
    case 'phone':
      return 'mobile';
    case 'console':
      return 'console';
    default:
      return 'other';
  }
}

const REGIONS: Record<Exclude<PriceBuyerGroupDto['region'], 'other'>, string[]> = {
  na: ['US', 'CA'],
  europe: [
    'GB',
    'IE',
    'FR',
    'DE',
    'NL',
    'BE',
    'LU',
    'ES',
    'PT',
    'IT',
    'AT',
    'CH',
    'DK',
    'SE',
    'NO',
    'FI',
    'IS',
    'PL',
    'CZ',
    'SK',
    'HU',
    'RO',
    'BG',
    'GR',
    'HR',
    'SI',
    'EE',
    'LV',
    'LT',
    'UA',
    'RS',
    'TR',
  ],
  latam: [
    'MX',
    'BR',
    'AR',
    'CL',
    'CO',
    'PE',
    'VE',
    'EC',
    'BO',
    'PY',
    'UY',
    'CR',
    'PA',
    'GT',
    'HN',
    'SV',
    'NI',
    'DO',
    'PR',
    'CU',
  ],
  apac: [
    'AU',
    'NZ',
    'JP',
    'KR',
    'CN',
    'TW',
    'HK',
    'SG',
    'MY',
    'TH',
    'PH',
    'ID',
    'VN',
    'IN',
    'PK',
    'BD',
  ],
};

export function regionOf(country: string | null): PriceBuyerGroupDto['region'] {
  if (!country) return 'other';
  const code = country.toUpperCase();
  for (const [region, codes] of Object.entries(REGIONS)) {
    if (codes.includes(code)) return region as PriceBuyerGroupDto['region'];
  }
  return 'other';
}

/** 2 significant figures: 349 → 350, 1234 → 1200. */
export function roundPaid(value: number): number {
  if (value <= 0) return 0;
  const magnitude = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
  return Math.round(value / magnitude) * magnitude;
}

export interface BuyerRow {
  spent: number;
  platform: string | null;
  country: string | null;
  maxPaid: number;
}

export function groupBuyers(rows: BuyerRow[]): PriceBuyerGroupDto[] {
  const groups = new Map<string, PriceBuyerGroupDto>();
  for (const row of rows) {
    const group = {
      tier: tierOf(row.spent),
      platform: platformOf(row.platform),
      region: regionOf(row.country),
      maxPaid: roundPaid(row.maxPaid),
    };
    const key = `${group.tier}|${group.platform}|${group.region}|${group.maxPaid}`;
    const found = groups.get(key);
    if (found) found.buyers += 1;
    else groups.set(key, { ...group, buyers: 1 });
  }
  return [...groups.values()].sort((a, b) => b.buyers - a.buyers);
}
