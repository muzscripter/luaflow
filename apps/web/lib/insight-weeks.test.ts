import type { MetricPointDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { insightWeekStats, insightWeeks } from './insight-weeks';

/** Daily points ending on 2026-10-28, oldest first, valued 1, 2, 3, … */
const series = (days: number): MetricPointDto[] =>
  Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.UTC(2026, 9, 28 - (days - 1 - i)));
    return { date: d.toISOString().slice(0, 10), value: i + 1, status: 'Valid' };
  });

describe('insightWeeks', () => {
  it('is empty without points', () => {
    expect(insightWeeks([])).toEqual([]);
  });

  it('counts seven-day weeks back from the latest reported day', () => {
    const weeks = insightWeeks(series(28));
    expect(weeks).toHaveLength(4);
    expect(weeks[0]).toEqual({
      index: 0,
      start: '2026-10-22',
      end: '2026-10-28',
      label: 'Oct 22 – Oct 28',
    });
    expect(weeks[3]).toMatchObject({ start: '2026-10-01', end: '2026-10-07' });
  });
});

describe('insightWeekStats', () => {
  it('summarizes the chosen week against the one before', () => {
    const points = series(14);
    const [latest, prior] = insightWeeks(points);
    const stats = insightWeekStats(points, latest!);
    expect(stats.days.map((d) => d.value)).toEqual([8, 9, 10, 11, 12, 13, 14]);
    expect(stats).toMatchObject({ average: 11, min: 8, max: 14, previous: 4 });
    expect(stats.change).toBeCloseTo(1.75);
    expect(insightWeekStats(points, prior!)).toMatchObject({
      average: 4,
      previous: null,
      change: null,
    });
  });

  it('has no numbers for a week Roblox did not report', () => {
    const points = series(7);
    const stats = insightWeekStats(points, insightWeeks(points)[2]!);
    expect(stats).toMatchObject({ days: [], average: null, min: null, max: null, change: null });
  });
});
