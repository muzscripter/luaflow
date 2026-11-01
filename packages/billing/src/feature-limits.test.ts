import type { TransactionClient } from '@luaflow/db';
import { describe, expect, it } from 'vitest';
import { FeatureLimits, featureLimitsFor } from './feature-limits.js';

/** A studio on `plan` with an active billing row; enough for planOf(). */
function txOn(plan: 'FREE' | 'CREATOR' | 'STUDIO' | 'STUDIO_PRO' | null) {
  const now = new Date();
  return {
    billingAccount: {
      findUnique: () =>
        Promise.resolve(
          plan === null
            ? null
            : {
                orgId: 'o',
                plan,
                status: 'ACTIVE',
                periodStart: now,
                periodEnd: new Date(now.getTime() + 30 * 86_400_000),
                trialEndsAt: null,
                cancelAt: null,
                graceUntil: null,
              },
        ),
    },
    compPlan: { findUnique: () => Promise.resolve(null) },
    $executeRaw: () => Promise.resolve(0),
  } as unknown as TransactionClient;
}

describe('featureLimitsFor', () => {
  it('caps every plan, Free per studio and paid plans per game', () => {
    expect(featureLimitsFor('FREE')).toEqual({
      funnels: { max: 1, per: 'studio' },
      experiments: { max: 1, per: 'studio' },
    });
    expect(featureLimitsFor('CREATOR').funnels).toEqual({ max: 5, per: 'game' });
    for (const plan of ['STUDIO', 'STUDIO_PRO'] as const) {
      expect(Number.isFinite(featureLimitsFor(plan).funnels.max)).toBe(true);
    }
    expect(
      featureLimitsFor('FREE', { FREE: { funnels: { max: 3, per: 'studio' } } }).funnels.max,
    ).toBe(3);
  });
});

describe('FeatureLimits', () => {
  const limits = new FeatureLimits({ pricingUrl: 'https://shiplua.com/pricing' });

  it('lets the count through below the cap and asks for the right scope', async () => {
    const scopes: string[] = [];
    await limits.assertCanAdd(txOn('CREATOR'), {
      orgId: 'o',
      feature: 'funnels',
      count: (per) => {
        scopes.push(per);
        return Promise.resolve(4);
      },
    });
    expect(scopes).toEqual(['game']);
  });

  it('refuses at the cap in one line that names the next plan, and treats no billing row as Free', async () => {
    await expect(
      limits.assertCanAdd(txOn(null), {
        orgId: 'o',
        feature: 'funnels',
        count: () => Promise.resolve(1),
      }),
    ).rejects.toMatchObject({
      code: 'plan_limit_reached',
      message:
        "You've used your 1 funnel on Individual. Upgrade to Pro for 5 funnels per game: https://shiplua.com/pricing",
    });
    await expect(
      limits.assertCanAdd(txOn('STUDIO_PRO'), {
        orgId: 'o',
        feature: 'experiments',
        count: () => Promise.resolve(50),
      }),
    ).rejects.toMatchObject({
      message:
        "You've used all 50 A/B tests for this game on Enterprise. Tests drafted in Studio count too; AI suggestions count only once you accept one.",
    });
  });
});
