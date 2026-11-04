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

/** No group may hold fewer buyers than this, so one big spender can never be picked out. */
export const MIN_GROUP = 5;

type Group = Omit<PriceBuyerGroupDto, 'buyers'> & { buyers: number };

const keyOf = (g: Omit<Group, 'buyers'>) => `${g.tier}|${g.platform}|${g.region}|${g.maxPaid}`;

function add(groups: Map<string, Group>, group: Omit<Group, 'buyers'>, buyers: number) {
  const found = groups.get(keyOf(group));
  if (found) found.buyers += buyers;
  else groups.set(keyOf(group), { ...group, buyers });
}

/**
 * Groups buyers by tier, platform, region and most paid, then folds every group under MIN_GROUP
 * buyers into coarser ones: first per tier (platform and region "other", most paid the lowest of
 * them, which keeps the estimate cautious), then one group for whatever is still too small. A
 * remainder under MIN_GROUP joins the largest group; fewer than MIN_GROUP buyers in all give none.
 */
export function groupBuyers(rows: BuyerRow[]): PriceBuyerGroupDto[] {
  if (rows.length < MIN_GROUP) return [];
  const fine = new Map<string, Group>();
  for (const row of rows) {
    add(
      fine,
      {
        tier: tierOf(row.spent),
        platform: platformOf(row.platform),
        region: regionOf(row.country),
        maxPaid: roundPaid(row.maxPaid),
      },
      1,
    );
  }
  const kept = new Map<string, Group>();
  const small: Group[] = [];
  for (const group of fine.values()) {
    if (group.buyers >= MIN_GROUP) add(kept, group, group.buyers);
    else small.push(group);
  }
  // Second pass: per tier.
  const leftover: Group[] = [];
  for (const tier of ['light', 'regular', 'big'] as const) {
    const members = small.filter((g) => g.tier === tier);
    const buyers = members.reduce((sum, g) => sum + g.buyers, 0);
    if (buyers === 0) continue;
    const coarse: Group = {
      tier,
      platform: 'other',
      region: 'other',
      maxPaid: Math.min(...members.map((g) => g.maxPaid)),
      buyers,
    };
    if (buyers >= MIN_GROUP) add(kept, coarse, buyers);
    else leftover.push(coarse);
  }
  // Last pass: whatever is still too small, together.
  const rest = leftover.reduce((sum, g) => sum + g.buyers, 0);
  if (rest > 0) {
    const largest = [...kept.values()].sort((a, b) => b.buyers - a.buyers)[0];
    if (rest >= MIN_GROUP || !largest) {
      const tier = [...leftover].sort((a, b) => b.buyers - a.buyers)[0]!.tier;
      add(
        kept,
        {
          tier,
          platform: 'other',
          region: 'other',
          maxPaid: Math.min(...leftover.map((g) => g.maxPaid)),
        },
        rest,
      );
    } else {
      largest.buyers += rest;
    }
  }
  return [...kept.values()].sort((a, b) => b.buyers - a.buyers);
}
