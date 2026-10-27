import { describe, expect, it } from 'vitest';
import {
  TIER_INTERVAL_MS,
  growthScore,
  likeRatio,
  nextSampleAt,
  percentChange,
  risingBand,
  tierFor,
  volatility,
} from './scoring.js';

describe('market scoring', () => {
  it('ranks a big game doubling above a tiny one growing tenfold', () => {
    expect(growthScore(40_000, 20_000)).toBeGreaterThan(growthScore(20, 2));
  });

  it('tiers by average players, and anything charted today is hot', () => {
    expect(tierFor({ avg7: 5, inChartToday: true, trackedForDays: 30 })).toBe('HOT');
    expect(tierFor({ avg7: 1500, inChartToday: false, trackedForDays: 30 })).toBe('HOT');
    expect(tierFor({ avg7: 150, inChartToday: false, trackedForDays: 30 })).toBe('WARM');
    expect(tierFor({ avg7: 20, inChartToday: false, trackedForDays: 30 })).toBe('COLD');
    expect(tierFor({ avg7: null, inChartToday: false, trackedForDays: 0 })).toBe('COLD');
    expect(tierFor({ avg7: 2, inChartToday: false, trackedForDays: 3 })).toBe('COLD');
    expect(tierFor({ avg7: 2, inChartToday: false, trackedForDays: 30 })).toBe('DORMANT');
  });

  it('jitters the next sample within ±20% of the interval', () => {
    const now = new Date('2026-10-27T00:00:00Z');
    const low = nextSampleAt(now, 'HOT', () => 0).getTime() - now.getTime();
    const high = nextSampleAt(now, 'HOT', () => 1).getTime() - now.getTime();
    expect(low).toBe(TIER_INTERVAL_MS.HOT * 0.8);
    expect(high).toBe(TIER_INTERVAL_MS.HOT * 1.2);
  });

  it('only ranks rising games with enough data and players', () => {
    expect(risingBand({ avg7: 300, prior7: 200, coverage7: 0.9 })).toBe('rising');
    expect(risingBand({ avg7: 60, prior7: 30, coverage7: 0.9 })).toBe('small-rising');
    expect(risingBand({ avg7: 20, prior7: 5, coverage7: 0.9 })).toBeNull();
    expect(risingBand({ avg7: 300, prior7: 200, coverage7: 0.5 })).toBeNull();
    expect(risingBand({ avg7: 200, prior7: 300, coverage7: 0.9 })).toBeNull();
  });

  it('computes plain ratios safely', () => {
    expect(percentChange(150, 100)).toBeCloseTo(0.5);
    expect(percentChange(150, 0)).toBeNull();
    expect(likeRatio(90, 10)).toBeCloseTo(0.9);
    expect(likeRatio(0, 0)).toBeNull();
    expect(volatility([10, 10, 10, 10, 10, 10, 10])).toBe(0);
    expect(volatility([10, 10])).toBeNull();
  });
});
