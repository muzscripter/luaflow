import { describe, expect, it } from 'vitest';
import {
  canCompare,
  dayBeforeChange,
  hoursPlayed,
  joinByDate,
  latestDay,
  lastDays,
  priorDays,
  revenuePerDailyUser,
  shiftDay,
  summarize,
  summarizes,
} from './game-metrics';

const day = (n: number) => shiftDay('2026-10-01', n);
const series = (values: number[], status: 'Valid' | 'Projected' = 'Valid') =>
  values.map((value, i) => ({ date: day(i), value, status }));

describe('windows', () => {
  it('takes calendar days, so a gap does not pull older days in', () => {
    const points = series([1, 2, 3, 4, 5]).filter((p) => p.value !== 4);
    expect(lastDays(points, 2).map((p) => p.value)).toEqual([5]);
    expect(priorDays(series([1, 2, 3, 4]), 2).map((p) => p.value)).toEqual([1, 2]);
  });

  it('compares only when the stored days cover two windows', () => {
    expect(canCompare('14d')).toBe(true);
    expect(canCompare('28d')).toBe(true);
    expect(canCompare('90d')).toBe(false);
  });
});

describe('summarize', () => {
  it('averages rates and compares with the window before', () => {
    const points = series([...Array(7).fill(10), ...Array(7).fill(12)]);
    const result = summarize(points, '7d', 'average');
    expect(result.value).toBe(12);
    expect(result.previous).toBe(10);
    expect(result.change).toBeCloseTo(0.2);
    expect(result.tentative).toBe(false);
  });

  it('sums revenue and marks projected days', () => {
    const points = [
      ...series(Array(7).fill(5)),
      ...series([1], 'Projected').map((p) => ({ ...p, date: day(7) })),
    ];
    const result = summarize(points, '7d', 'sum');
    expect(result.value).toBe(31);
    expect(result.tentative).toBe(true);
  });

  it('reads a daily peak at its highest day', () => {
    expect(summarizes('PeakConcurrentPlayers')).toBe('max');
    const points = ['2026-10-01', '2026-10-02', '2026-10-03'].map((date, i) => ({
      date,
      value: [40, 90, 60][i]!,
      status: null,
    }));
    expect(summarize(points, '7d', 'max').value).toBe(90);
  });

  it('gives no change when the previous window is mostly missing', () => {
    const result = summarize(series([1, 1, 1, 1, 1, 1, 1, 2]), '7d', 'average');
    expect(result.previous).toBeNull();
    expect(result.change).toBeNull();
  });
});

describe('derived series', () => {
  it('divides revenue by players only on days with both', () => {
    const revenue = series([100, 50, 30]);
    const dau = series([10, 0]);
    expect(revenuePerDailyUser(revenue, dau)).toEqual([
      { date: day(0), value: 10, status: 'Valid' },
    ]);
  });

  it('turns playtime per player into hours played', () => {
    expect(hoursPlayed(series([30, 60]), series([120]))).toEqual([
      { date: day(0), value: 60, status: 'Valid' },
    ]);
  });

  it('cuts several series from the newest day, so a late metric cannot widen the range', () => {
    const recent = [{ date: '2026-10-20' }, { date: '2026-10-26' }];
    const late = [{ date: '2026-09-01' }, { date: '2026-09-26' }];
    const end = latestDay([{ points: late }, { points: recent }]);
    expect(end).toBe('2026-10-26');
    expect(lastDays(late, 28, end)).toEqual([]);
    expect(latestDay([])).toBeUndefined();
  });

  it('joins series newest first with gaps as null', () => {
    const rows = joinByDate([
      { key: 'a', points: [{ date: day(0), value: 1 }] },
      { key: 'b', points: [{ date: day(1), value: 2 }] },
    ]);
    expect(rows).toEqual([
      { date: day(1), values: { a: null, b: 2 } },
      { date: day(0), values: { a: 1, b: null } },
    ]);
  });
});

describe('dayBeforeChange', () => {
  it('compares the last day with the day right before it', () => {
    expect(dayBeforeChange(series([100, 110]))).toBeCloseTo(0.1);
    expect(dayBeforeChange(series([100, 80]))).toBeCloseTo(-0.2);
  });
  it('makes no claim without that exact day or with a zero base', () => {
    expect(dayBeforeChange(series([100, 110, 120]).filter((p) => p.value !== 110))).toBeNull();
    expect(dayBeforeChange(series([0, 5]))).toBeNull();
    expect(dayBeforeChange(series([5]))).toBeNull();
    expect(dayBeforeChange([])).toBeNull();
  });
});
