import { ExperimentPlanSchema } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { estimatePlan, type Baseline } from './plan.js';

function baseline(players: number, perDay: number, d1Share = 0.2): Baseline {
  const d1n = players;
  return {
    reach: Array.from({ length: 28 }, (_, i) => Math.min(players, perDay * (i + 1))),
    aggregate: {
      variantKey: 'baseline',
      exposed: players,
      d1: { n: d1n, successes: Math.round(d1n * d1Share) },
      d7: { n: 0, successes: 0 },
      sessions: { n: players, sum: players * 2, sumSquares: players * 5 },
      playtime: { n: players, sum: players * 600, sumSquares: players * 600 * 600 * 2 },
      revenue: { n: players, sum: players * 10, sumSquares: players * 400 },
      payers: { n: players, successes: Math.round(players * 0.05) },
      errors: { n: players, successes: Math.round(players * 0.02) },
    },
  };
}

const plan = (b: Baseline, mde = 0.1, primaryMetric = 'd1_retention' as const) => {
  const result = estimatePlan(
    { primaryMetric, plannedMde: mde, variants: 2, enrollmentPercent: 100 },
    b,
  );
  ExperimentPlanSchema.parse(result);
  return result;
};

describe('sizing a test from recent traffic', () => {
  it('estimates days from the reach curve, plus the metric lag', () => {
    // 6,507 per variant at a 20% D1 baseline; 13,014 total at 1,000 new players a day = day 14.
    const r = plan(baseline(28_000, 1000));
    expect(r.requiredPerVariant).toBe(6507);
    expect(r.estimatedDays).toBe(16);
    expect(r.summary).toContain('16 days');
  });

  it('never plans under a full week', () => {
    expect(plan(baseline(100_000, 20_000)).estimatedDays).toBe(7);
  });

  it('says when four weeks of traffic are not enough', () => {
    const r = plan(baseline(2000, 80));
    expect(r.estimatedDays).toBeNull();
    expect(r.summary).toMatch(/longer than four weeks/);
  });

  it('refuses to size without data', () => {
    const r = plan(baseline(10, 1));
    expect(r.requiredPerVariant).toBeNull();
    expect(r.estimatedDays).toBeNull();
    expect(r.summary).toMatch(/Too little shipLua SDK data/);
  });
});
