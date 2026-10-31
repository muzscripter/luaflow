import { describe, expect, it } from 'vitest';
import {
  assertMarketEntitled,
  entitlementsForPlan,
  finderUsesAdvanced,
  marketUnlock,
} from './entitlements.js';
import { AppError } from '@luaflow/contracts';

describe('entitlementsForPlan', () => {
  it('keeps Early Access and does not invent a demo plan id', () => {
    const free = entitlementsForPlan('FREE', { freeAuditAllowance: 2 });
    expect(free.plan).toBe('FREE');
    expect(free.earlyAccess).toBe(true);
    expect(free.demo).toBe(false);
    expect(free.limits.marketOpportunities).toBe(3);
    expect(free.limits.freeAuditCredits).toBe(2);
    expect(free.limits.marketFinderAdvanced).toBe(false);
  });

  it('demo overlay tightens caps without renaming the plan', () => {
    const demo = entitlementsForPlan('CREATOR', { demo: true, freeAuditAllowance: 2 });
    expect(demo.plan).toBe('CREATOR');
    expect(demo.demo).toBe(true);
    expect(demo.earlyAccess).toBe(true);
    expect(demo.limits.marketOpportunities).toBe(3);
    expect(demo.limits.marketFinderAdvanced).toBe(false);
  });

  it('Pro Plus unlocks full intel and unlimited opportunities', () => {
    const studio = entitlementsForPlan('STUDIO');
    expect(studio.limits.marketOpportunities).toBeNull();
    expect(studio.limits.marketIntelFull).toBe(true);
    expect(studio.limits.marketFinderAdvanced).toBe(true);
  });
});

describe('assertMarketEntitled', () => {
  it('blocks advanced finder and compare overages for Individual', () => {
    const { limits } = entitlementsForPlan('FREE');
    expect(() => assertMarketEntitled(limits, 'market.finder.advanced')).toThrow(AppError);
    expect(() => assertMarketEntitled(limits, 'market.compare', { compareCount: 3 })).toThrow(
      AppError,
    );
    expect(() => assertMarketEntitled(limits, 'market.compare', { compareCount: 2 })).not.toThrow();
  });
});

describe('finderUsesAdvanced', () => {
  it('detects paid filters only', () => {
    expect(finderUsesAdvanced({ genre: 'Adventure' } as never)).toBe(false);
    expect(finderUsesAdvanced({ momentum: ['breakout'] })).toBe(true);
    expect(finderUsesAdvanced({ minOpportunity: 40 })).toBe(true);
    expect(finderUsesAdvanced({ foundEarly: true })).toBe(true);
  });
});

describe('marketUnlock', () => {
  it('points locked opportunities at Pro without leaking row data', () => {
    const unlock = marketUnlock('market.opportunities');
    expect(unlock.unlocksOnPlan).toBe('CREATOR');
    expect(unlock.cta.href).toBe('billing');
    expect(unlock.demoAvailable).toBe(true);
  });
});
