import { describe, expect, it } from 'vitest';
import {
  betaIncomplete,
  chiSquareP,
  gammaP,
  lnGamma,
  meanEstimate,
  normalCdf,
  proportionEstimate,
  relativeLift,
  sampleSizeMean,
  sampleSizeProportion,
  sampleVariance,
  srmPValue,
  twoProportionZTest,
  twoSidedNormalP,
  twoSidedTP,
  welchTTest,
  type MeanSample,
} from './stats.js';

function sample(values: number[]): MeanSample {
  return {
    n: values.length,
    sum: values.reduce((a, b) => a + b, 0),
    sumSquares: values.reduce((a, b) => a + b * b, 0),
  };
}

describe('special functions', () => {
  it('matches known values of ln Γ', () => {
    expect(lnGamma(1)).toBeCloseTo(0, 10);
    expect(lnGamma(5)).toBeCloseTo(Math.log(24), 10);
    expect(lnGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 10);
    expect(lnGamma(100)).toBeCloseTo(359.1342053695754, 8);
  });

  it('computes the normal CDF and tails', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 12);
    expect(normalCdf(1.959963984540054)).toBeCloseTo(0.975, 9);
    expect(normalCdf(-1)).toBeCloseTo(0.15865525393145707, 9);
    expect(twoSidedNormalP(3.290526731491926)).toBeCloseTo(0.001, 9);
    expect(twoSidedNormalP(6)).toBeGreaterThan(0);
    expect(twoSidedNormalP(6)).toBeCloseTo(1.973e-9, 11);
  });

  it('computes the incomplete gamma and chi-square tail', () => {
    expect(gammaP(1, 1)).toBeCloseTo(1 - Math.exp(-1), 12);
    // Critical values: χ²(1) 3.841 → 0.05, χ²(2) 13.816 → 0.001, χ²(4) 9.488 → 0.05.
    expect(chiSquareP(3.841458820694124, 1)).toBeCloseTo(0.05, 8);
    expect(chiSquareP(13.815510557964274, 2)).toBeCloseTo(0.001, 9);
    expect(chiSquareP(9.487729036781154, 4)).toBeCloseTo(0.05, 8);
    expect(chiSquareP(0, 3)).toBe(1);
  });

  it('computes the incomplete beta and Student t tail', () => {
    expect(betaIncomplete(0.5, 2, 2)).toBeCloseTo(0.5, 12);
    expect(betaIncomplete(0.3, 1, 1)).toBeCloseTo(0.3, 12);
    // t critical values: df 10 → 2.228 (0.05), df 3 → 3.182 (0.05), df 30 → 2.750 (0.01).
    expect(twoSidedTP(2.228138851986274, 10)).toBeCloseTo(0.05, 8);
    expect(twoSidedTP(3.182446305284263, 3)).toBeCloseTo(0.05, 8);
    expect(twoSidedTP(2.749995653567, 30)).toBeCloseTo(0.01, 8);
    expect(twoSidedTP(0, 12)).toBeCloseTo(1, 12);
    expect(twoSidedTP(1.96, 1e6)).toBeCloseTo(twoSidedNormalP(1.96), 6);
  });
});

describe('estimates', () => {
  it('gives a Wilson interval inside [0, 1]', () => {
    const e = proportionEstimate({ n: 10, successes: 0 });
    expect(e.mean).toBe(0);
    expect(e.ci?.[0]).toBe(0);
    expect(e.ci?.[1]).toBeCloseTo(0.2775, 3);
    const mid = proportionEstimate({ n: 100, successes: 50 });
    expect(mid.ci?.[0]).toBeCloseTo(0.4038, 3);
    expect(mid.ci?.[1]).toBeCloseTo(0.5962, 3);
    expect(proportionEstimate({ n: 0, successes: 0 }).mean).toBeNull();
  });

  it('computes mean, variance and interval from running sums', () => {
    const s = sample([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(sampleVariance(s)).toBeCloseTo(32 / 7, 12);
    const e = meanEstimate(s);
    expect(e.mean).toBe(5);
    expect(e.ci?.[0]).toBeCloseTo(5 - 1.959964 * Math.sqrt(32 / 7 / 8), 5);
    expect(meanEstimate({ n: 0, sum: 0, sumSquares: 0 }).mean).toBeNull();
  });
});

describe('two-proportion z test', () => {
  it('matches a textbook example', () => {
    // 200/1000 vs 250/1000: pooled p 0.225, z = 0.05 / sqrt(0.225·0.775·0.002) ≈ 2.6774.
    const r = twoProportionZTest({ n: 1000, successes: 200 }, { n: 1000, successes: 250 });
    expect(r.statistic).toBeCloseTo(2.6774, 3);
    expect(r.pValue).toBeCloseTo(0.0074196, 6);
  });

  it('is symmetric and handles degenerate input', () => {
    const a = twoProportionZTest({ n: 500, successes: 100 }, { n: 400, successes: 70 });
    const b = twoProportionZTest({ n: 400, successes: 70 }, { n: 500, successes: 100 });
    expect(a.pValue).toBeCloseTo(b.pValue ?? 0, 12);
    expect(twoProportionZTest({ n: 10, successes: 0 }, { n: 10, successes: 0 }).pValue).toBe(1);
    expect(twoProportionZTest({ n: 0, successes: 0 }, { n: 10, successes: 1 }).pValue).toBeNull();
  });
});

describe('Welch t test', () => {
  it('matches a hand-computed example with small samples', () => {
    const control = sample([19.8, 20.4, 19.6, 17.8, 18.5, 18.9, 18.3, 18.9, 19.5, 22.0]);
    const variant = sample([28.2, 26.6, 20.1, 23.3, 25.2, 22.1, 17.7, 27.6, 20.6, 13.7]);
    const r = welchTTest(control, variant);
    // Reference computed by hand and by numerically integrating the t density:
    // t = 2.07401, df = 10.2092, p = 0.06428.
    expect(r.statistic).toBeCloseTo(2.07401, 4);
    expect(r.df).toBeCloseTo(10.2092, 3);
    expect(r.pValue).toBeCloseTo(0.06428, 4);
  });

  it('approaches the normal test for large samples', () => {
    const control: MeanSample = { n: 50_000, sum: 50_000 * 10, sumSquares: 50_000 * (100 + 25) };
    const variant: MeanSample = {
      n: 50_000,
      sum: 50_000 * 10.1,
      sumSquares: 50_000 * (102.01 + 25),
    };
    const r = welchTTest(control, variant);
    const z = 0.1 / Math.sqrt((25 * 50_000) / 49_999 / 50_000 + (25 * 50_000) / 49_999 / 50_000);
    expect(r.pValue).toBeCloseTo(twoSidedNormalP(z), 5);
  });

  it('handles zero variance and tiny samples', () => {
    expect(welchTTest(sample([1, 1, 1]), sample([1, 1, 1])).pValue).toBe(1);
    expect(welchTTest(sample([1]), sample([1, 2])).pValue).toBeNull();
  });
});

describe('relative lift', () => {
  it('gives the ratio and a delta-method interval', () => {
    const control = proportionEstimate({ n: 1000, successes: 200 });
    const variant = proportionEstimate({ n: 1000, successes: 250 });
    const r = relativeLift(control, variant);
    expect(r.lift).toBeCloseTo(0.25, 12);
    const v = (0.25 * 0.75) / 1000 / 0.04 + (0.0625 * ((0.2 * 0.8) / 1000)) / 0.0016;
    expect(r.ci?.[0]).toBeCloseTo(0.25 - 1.959964 * Math.sqrt(v), 5);
    expect(r.ci?.[1]).toBeCloseTo(0.25 + 1.959964 * Math.sqrt(v), 5);
  });

  it('is null when control is zero', () => {
    const zero = proportionEstimate({ n: 100, successes: 0 });
    expect(relativeLift(zero, proportionEstimate({ n: 100, successes: 3 })).lift).toBeNull();
  });
});

describe('sample ratio mismatch', () => {
  it('does not flag a balanced split', () => {
    expect(srmPValue([5000, 5030], [50, 50])).toBeGreaterThan(0.5);
  });

  it('flags a clear mismatch', () => {
    expect(srmPValue([5000, 5400], [50, 50])).toBeLessThan(0.001);
  });

  it('respects uneven planned allocation', () => {
    expect(srmPValue([8000, 2000], [80, 20])).toBeCloseTo(1, 6);
    // χ² = 0 + 50²/3000 + 50²/4000 = 1.4583 with 2 df, so p = exp(-χ²/2).
    expect(srmPValue([3000, 3050, 3950], [30, 30, 40])).toBeCloseTo(Math.exp(-1.4583333 / 2), 6);
    expect(srmPValue([3000, 3300, 3700], [30, 30, 40])).toBeLessThan(0.001);
  });

  it('is null without data', () => {
    expect(srmPValue([0, 0], [50, 50])).toBeNull();
  });
});

describe('sample size', () => {
  it('matches the standard proportion formula', () => {
    // Baseline 20%, +10% relative (to 22%): ≈ 6,507 per variant.
    expect(sampleSizeProportion(0.2, 0.1)).toBe(6507);
    expect(sampleSizeProportion(0, 0.1)).toBeNull();
    expect(sampleSizeProportion(0.95, 0.1)).toBeNull();
  });

  it('matches the standard mean formula', () => {
    // Mean 100, sd 50, 5% MDE (δ = 5): 2·(2.8016)²·2500/25 ≈ 1570.
    expect(sampleSizeMean(100, 50, 0.05)).toBe(1570);
    expect(sampleSizeMean(0, 1, 0.05)).toBeNull();
  });
});
