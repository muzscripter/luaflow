import { describe, expect, it } from 'vitest';
import { DEFAULT_FREE_AUDIT_CREDITS, PLANS, TOP_UP_PACKS } from './catalog.js';
import { HOLD_CREDITS } from './pricing.js';
import { buildPublicCatalog } from './public-catalog.js';

describe('buildPublicCatalog', () => {
  it('mirrors plan and pack definitions with purchasable off by default', () => {
    const catalog = buildPublicCatalog();
    expect(catalog.plans.map((plan) => plan.id)).toEqual(PLANS.map((plan) => plan.id));
    expect(catalog.plans.every((plan) => plan.purchasable === false)).toBe(true);
    expect(catalog.packs.map((pack) => pack.id)).toEqual(TOP_UP_PACKS.map((pack) => pack.id));
    expect(catalog.packs.every((pack) => pack.purchasable === false)).toBe(true);
    expect(catalog.holdEstimates).toEqual(HOLD_CREDITS);
    expect(catalog.freeAuditAllowance).toBe(DEFAULT_FREE_AUDIT_CREDITS);
    expect(catalog.demoEnabled).toBe(false);
    expect(catalog.earlyAccess).toBe(true);
  });

  it('shows the same configured slots and credit allowance as enforcement', () => {
    const catalog = buildPublicCatalog({
      accountLimits: { FREE: { games: 3, studios: 2 } },
      aiTerms: { FREE: { monthlyCredits: 75 } },
    });
    expect(catalog.plans[0]?.limits).toMatchObject({ maxGames: 3, maxStudios: 2 });
    expect(catalog.plans[0]?.monthlyCredits).toBe(75);
    expect(catalog.plans[0]?.highlights).toContain('75 AI credits a month');
  });

  it('marks only priced Stripe products as purchasable', () => {
    const catalog = buildPublicCatalog({
      purchasable: { CREATOR: true, credits_1000: true },
      demoEnabled: true,
      freeAuditAllowance: 5,
    });
    expect(catalog.plans.find((plan) => plan.id === 'CREATOR')?.purchasable).toBe(true);
    expect(catalog.plans.find((plan) => plan.id === 'STUDIO')?.purchasable).toBe(false);
    expect(catalog.plans.find((plan) => plan.id === 'FREE')?.purchasable).toBe(false);
    expect(catalog.packs.find((pack) => pack.id === 'credits_1000')?.purchasable).toBe(true);
    expect(catalog.packs.find((pack) => pack.id === 'credits_3000')?.purchasable).toBe(false);
    expect(catalog.demoEnabled).toBe(true);
    expect(catalog.freeAuditAllowance).toBe(5);
    expect(catalog.plans.find((plan) => plan.id === 'FREE')?.limits.freeAuditCredits).toBe(5);
  });
});
