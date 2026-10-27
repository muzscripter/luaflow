import { describe, expect, it } from 'vitest';
import { isRange, rangeDays, slicePrior, sliceToRange } from './range';

const days = (from: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    date: new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    value: i,
  }));

describe('rangeDays', () => {
  it('maps each range to its day count', () => {
    expect(rangeDays('7d')).toBe(7);
    expect(rangeDays('14d')).toBe(14);
    expect(rangeDays('28d')).toBe(28);
    expect(rangeDays('90d')).toBe(90);
  });
  it('recognises only known ranges', () => {
    expect(isRange('28d')).toBe(true);
    expect(isRange('30d')).toBe(false);
    expect(isRange(null)).toBe(false);
  });
});

describe('sliceToRange', () => {
  const points = days('2026-09-01', 40);

  it('keeps the last N days ending at the last point, inclusive', () => {
    const week = sliceToRange(points, '7d');
    expect(week).toHaveLength(7);
    expect(week[0]?.date).toBe('2026-10-04');
    expect(week.at(-1)?.date).toBe('2026-10-10');
  });

  it('anchors on an explicit end date and tolerates gaps', () => {
    const sparse = points.filter((_, i) => i % 2 === 0);
    const week = sliceToRange(sparse, '7d', { end: '2026-09-14' });
    expect(week.map((p) => p.date)).toEqual(['2026-09-09', '2026-09-11', '2026-09-13']);
  });

  it('returns the prior window of the same length', () => {
    const prior = slicePrior(points, '14d');
    expect(prior).toHaveLength(14);
    expect(prior[0]?.date).toBe('2026-09-13');
    expect(prior.at(-1)?.date).toBe('2026-09-26');
  });

  it('handles ISO timestamps and empty input', () => {
    expect(sliceToRange([], '28d')).toEqual([]);
    const iso = [{ date: '2026-10-01T12:00:00Z' }, { date: '2026-10-09T08:00:00Z' }];
    expect(sliceToRange(iso, '7d')).toEqual([{ date: '2026-10-09T08:00:00Z' }]);
  });
});
