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

  it('rounds the most paid to 2 significant figures and merges equal groups', () => {
    expect([roundPaid(0), roundPaid(7), roundPaid(349), roundPaid(1234)]).toEqual([
      0, 7, 350, 1200,
    ]);
    const groups = groupBuyers([
      { spent: 100, platform: 'mobile', country: 'US', maxPaid: 99 },
      { spent: 120, platform: 'phone', country: 'CA', maxPaid: 100 },
      { spent: 9000, platform: 'desktop', country: 'DE', maxPaid: 1000 },
    ]);
    expect(groups).toEqual([
      { tier: 'light', platform: 'mobile', region: 'na', maxPaid: 99, buyers: 1 },
      { tier: 'light', platform: 'mobile', region: 'na', maxPaid: 100, buyers: 1 },
      { tier: 'big', platform: 'desktop', region: 'europe', maxPaid: 1000, buyers: 1 },
    ]);
  });
});
