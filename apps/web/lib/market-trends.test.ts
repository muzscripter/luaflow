import { describe, expect, it } from 'vitest';
import {
  ageLabel,
  basisNote,
  gameGrowth,
  growthLabel,
  isEarlyTrend,
  sinceLabel,
} from './market-trends';

const NOW = Date.parse('2026-10-30T12:00:00Z');

describe('market trend labels', () => {
  it('labels growth by its comparison', () => {
    expect(growthLabel(0.42, '7d')).toBe('+42% w/w');
    expect(growthLabel(0.1, '24h')).toBe('+10% vs yesterday');
  });

  it('says when weekly comparisons arrive instead of "unavailable"', () => {
    expect(basisNote('24h', 3)).toBe('Daily comparison (weekly in 3 days)');
    expect(basisNote('24h', 1)).toBe('Daily comparison (weekly in 1 day)');
    expect(gameGrowth({ change7: null, change1: 0.25 }, 5)).toBe('+25% vs yesterday');
    expect(gameGrowth({ change7: null, change1: null }, 5)).toBe(
      'Daily comparison (weekly in 5 days)',
    );
    expect(gameGrowth({ change7: -0.1, change1: 0.3 }, null)).toBe('−10% w/w');
  });

  it('flags early trends from computed stage and basis only', () => {
    expect(isEarlyTrend({ stage: 'emerging', basis: '7d' })).toBe(true);
    expect(isEarlyTrend({ stage: 'growing', basis: '24h' })).toBe(true);
    expect(isEarlyTrend({ stage: 'growing', basis: '7d' })).toBe(false);
    expect(isEarlyTrend({ stage: 'peaking', basis: '7d' })).toBe(false);
  });

  it('dates trends and games', () => {
    expect(sinceLabel('2026-10-21', NOW)).toBe('Since Oct 21 · 9 days');
    expect(ageLabel('2026-10-20T00:00:00Z', NOW)).toBe('10d');
    expect(ageLabel('2026-01-01T00:00:00Z', NOW)).toBe('10 mo');
    expect(ageLabel(null, NOW)).toBe('—');
  });
});
