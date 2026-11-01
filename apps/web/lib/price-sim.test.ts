import type { PriceSimProductDto } from '@luaflow/contracts';
import { SaveExperimentRequestSchema } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { priceSteps, priceTestDraft, simulatePrice } from './price-sim';

const product: PriceSimProductDto = {
  name: 'GamePass:1',
  productType: 'gamepass',
  productId: '1',
  price: 100,
  purchases: 40,
  buyers: 40,
  groups: [
    { tier: 'big', platform: 'desktop', region: 'na', maxPaid: 1000, buyers: 10 },
    { tier: 'light', platform: 'mobile', region: 'latam', maxPaid: 100, buyers: 30 },
  ],
};

describe('simulatePrice', () => {
  it('keeps everyone at today’s price', () => {
    const e = simulatePrice(product, 100);
    expect(e.keep).toBe(40);
    expect(e.extra).toBe(0);
    expect(e.robuxThen).toBeCloseTo(e.robuxNow);
  });

  it('keeps proven spenders on a raise and loses price-sensitive buyers', () => {
    const e = simulatePrice(product, 200);
    // Big spenders already paid R$1000: 9 of 10 stay. Light mobile LatAm: (0.5)^2.1 of 30 ≈ 7.
    expect(e.byTier).toEqual([
      { tier: 'light', buyers: 30, keep: 7 },
      { tier: 'big', buyers: 10, keep: 9 },
    ]);
    expect(e.keep).toBe(16);
  });

  it('adds some buyers on a cut, at most double', () => {
    const e = simulatePrice(product, 25);
    expect(e.keep).toBe(40);
    expect(e.extra).toBeLessThanOrEqual(40);
    expect(e.extra).toBeGreaterThan(30);
  });
});

describe('priceSteps', () => {
  it('offers round prices from a quarter to 4× and includes today’s price', () => {
    const steps = priceSteps(99);
    expect(steps[0]).toBe(25);
    expect(steps.at(-1)).toBe(395);
    expect(steps).toContain(99);
  });
});

describe('priceTestDraft', () => {
  it('is a valid draft with today’s price as the control', () => {
    const draft = priceTestDraft(product, 'VIP Pass', 150);
    expect(SaveExperimentRequestSchema.parse(draft).variants[0]).toMatchObject({
      key: 'Current',
      isControl: true,
      value: 100,
    });
    expect(draft.key).toBe('Price_VIPPass_150');
  });
});
