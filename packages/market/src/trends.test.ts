import { describe, expect, it } from 'vitest';
import { growthStart, megaThreshold, risingBandDaily, trendStage } from './scoring.js';
import { lastSeriesDay } from './market.service.js';
import { groupThemes, trendRising, type TrendRow } from './trends.js';

const NOW = new Date('2026-10-30T00:00:00Z');
const DAY = 86_400_000;

const row = (over: Partial<TrendRow> & { universeId: string }): TrendRow => ({
  avg1: null,
  prior1: null,
  avg7: null,
  prior7: null,
  coverage7: null,
  opportunity: null,
  robloxCreatedAt: new Date(NOW.getTime() - 30 * DAY),
  robloxUpdatedAt: null,
  tags: [],
  ...over,
});

describe('trendRising', () => {
  it('ranks weekly risers by opportunity, without mega or stale games', () => {
    const rows = [
      row({ universeId: 'big', avg7: 30_000, prior7: 20_000, coverage7: 1, opportunity: 90 }),
      row({ universeId: 'low', avg7: 200, prior7: 100, coverage7: 1, opportunity: 40 }),
      row({ universeId: 'high', avg7: 120, prior7: 100, coverage7: 1, opportunity: 70 }),
      row({ universeId: 'thin', avg7: 500, prior7: 100, coverage7: 0.3, opportunity: 99 }),
      row({ universeId: 'tiny', avg7: 20, prior7: 5, coverage7: 1, opportunity: 99 }),
      row({
        universeId: 'old',
        avg7: 500,
        prior7: 100,
        coverage7: 1,
        opportunity: 95,
        robloxCreatedAt: new Date(NOW.getTime() - 900 * DAY),
        robloxUpdatedAt: new Date(NOW.getTime() - 90 * DAY),
      }),
    ];
    const result = trendRising(rows, NOW, 20_000);
    expect(result.basis).toBe('7d');
    expect(result.rows.map((r) => r.universeId)).toEqual(['high', 'low']);
  });

  it('falls back to day over day ("early") while no week compares', () => {
    const rows = [
      row({ universeId: 'a', avg1: 60, prior1: 30 }),
      row({ universeId: 'b', avg1: 300, prior1: 250 }),
      row({ universeId: 'c', avg1: 40, prior1: 50 }),
    ];
    const result = trendRising(rows, NOW, 20_000);
    expect(result.basis).toBe('24h');
    expect(result.rows.map((r) => r.universeId)).toEqual(['a', 'b']);
  });
});

describe('groupThemes', () => {
  it('keeps themes with four or more rising games and sums their growth', () => {
    const rising = [1, 2, 3, 4, 5].map((i) =>
      row({ universeId: `b${i}`, avg7: 200, prior7: 100, tags: ['biking'] }),
    );
    rising.push(row({ universeId: 'x', avg7: 200, prior7: 100, tags: ['tycoon'] }));
    const themes = groupThemes(rising, '7d');
    expect(themes).toHaveLength(1);
    expect(themes[0]).toMatchObject({ theme: 'biking', games: 5, players: 1000, change: 1 });
    expect(themes[0]?.rows).toHaveLength(5);
    expect(themes[0]?.members).toHaveLength(5);
  });
});

describe('theme membership', () => {
  it('keeps every member for totals while showing at most five', () => {
    const rising = [1, 2, 3, 4, 5, 6, 7].map((i) =>
      row({ universeId: `t${i}`, avg7: 200, prior7: 100, tags: ['tycoon'] }),
    );
    const [theme] = groupThemes(rising, '7d');
    expect(theme?.rows).toHaveLength(5);
    expect(theme?.members).toHaveLength(7);
    expect(theme?.players).toBe(1400);
  });
});

describe('lastSeriesDay', () => {
  it('ends completed series yesterday (UTC)', () => {
    const at = new Date('2026-10-30T00:30:00Z');
    expect(new Date(lastSeriesDay(at, false)).toISOString()).toBe('2026-10-30T00:00:00.000Z');
    expect(new Date(lastSeriesDay(at, true)).toISOString()).toBe('2026-10-29T00:00:00.000Z');
  });
});

describe('scoring helpers', () => {
  it('bands day-over-day growth like the weekly bands', () => {
    expect(risingBandDaily({ avg1: 150, prior1: 100 })).toBe('rising');
    expect(risingBandDaily({ avg1: 40, prior1: 30 })).toBe('small-rising');
    expect(risingBandDaily({ avg1: 40, prior1: 50 })).toBeNull();
  });

  it('takes the smaller of the top-N cutoff and the floor', () => {
    expect(megaThreshold(5_000, 20_000)).toBe(5_000);
    expect(megaThreshold(null, 20_000)).toBe(20_000);
    expect(megaThreshold(80_000, 20_000)).toBe(20_000);
  });

  it('finds where a rise began and computes its stage', () => {
    const rise = [100, 90, 80, 85, 120, 160, 220, 300, 400, 520, 650];
    expect(growthStart(rise)).toBe(2);
    expect(trendStage(rise)).toBe('growing');
    expect(trendStage([100, 100, 100, 100, 100, 100, 100, 120, 180, 260])).toBe('emerging');
    expect(trendStage([500, 480, 470, 450, 400, 380, 360, 330, 300])).toBe('dying');
    expect(trendStage([100, 200, 400, 600, 640, 650, 640, 620, 630])).toBe('peaking');
    expect(trendStage([1, 2])).toBeNull();
  });
});
