import { describe, expect, it } from 'vitest';
import { groupBuyers, platformOf, regionOf, roundPaid, tierOf } from './price-sim-math.js';

describe('price simulator buyer groups', () => {
  it('sorts buyers into tiers, platforms and regions', () => {
    expect([tierOf(0), tierOf(499), tierOf(500), tierOf(5000)]).toEqual([
      'light',
      'light',
      'regular',
      'big',
    ]);
    expect([platformOf('tablet'), platformOf('PC'), platformOf(null)]).toEqual([
      'mobile',
      'desktop',
      'other',
    ]);
    expect([
      regionOf('us'),
      regionOf('BR'),
      regionOf('PH'),
      regionOf('ZA'),
      regionOf(null),
    ]).toEqual(['na', 'latam', 'apac', 'other', 'other']);
  });

  it('rounds the most paid to 2 significant figures', () => {
    expect([roundPaid(0), roundPaid(7), roundPaid(349), roundPaid(1234)]).toEqual([
      0, 7, 350, 1200,
    ]);
  });

  const buyer = (spent: number, platform: string, country: string, maxPaid: number) => ({
    spent,
    platform,
    country,
    maxPaid,
  });
  const many = (n: number, row: ReturnType<typeof buyer>) => Array.from({ length: n }, () => row);

  it('keeps groups of 5 or more and merges smaller ones by tier', () => {
    const groups = groupBuyers([
      ...many(6, buyer(100, 'mobile', 'US', 99)),
      ...many(3, buyer(9000, 'desktop', 'DE', 1000)),
      ...many(2, buyer(8000, 'console', 'BR', 500)),
      ...many(4, buyer(600, 'mobile', 'PH', 200)),
      ...many(1, buyer(700, 'desktop', 'US', 300)),
    ]);
    expect(groups).toEqual([
      { tier: 'light', platform: 'mobile', region: 'na', maxPaid: 99, buyers: 6 },
      { tier: 'regular', platform: 'other', region: 'other', maxPaid: 200, buyers: 5 },
      { tier: 'big', platform: 'other', region: 'other', maxPaid: 500, buyers: 5 },
    ]);
  });

  it('never returns a group under 5 buyers, and nothing under 5 in all', () => {
    expect(groupBuyers(many(4, buyer(9000, 'desktop', 'US', 5000)))).toEqual([]);
    const rows = [
      ...many(7, buyer(100, 'mobile', 'US', 99)),
      ...many(1, buyer(9000, 'desktop', 'DE', 1000)),
      ...many(2, buyer(600, 'mobile', 'PH', 200)),
    ];
    const groups = groupBuyers(rows);
    expect(groups.every((g) => g.buyers >= 5)).toBe(true);
    expect(groups.reduce((sum, g) => sum + g.buyers, 0)).toBe(rows.length);
    // The single big spender is folded into the largest group, not shown on its own.
    expect(groups).toEqual([
      { tier: 'light', platform: 'mobile', region: 'na', maxPaid: 99, buyers: 10 },
    ]);
  });
});
