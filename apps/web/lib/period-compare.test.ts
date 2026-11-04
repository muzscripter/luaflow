import type { InsightMetricDto, InsightMetricId } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { shiftDay } from './game-metrics';
import { afterUpdate, compareHeadline, comparePeriods, windowDays } from './period-compare';

const day = (n: number) => shiftDay('2026-10-01', n);
const metric = (
  id: InsightMetricId,
  value: (i: number) => number,
  unit: InsightMetricDto['unit'] = 'share',
  better: 'higher' | 'lower' = 'higher',
): InsightMetricDto => ({
  ref: `metric:p:${id}`,
  metric: id,
  label: id,
  description: '',
  unit,
  better,
  group: 'engagement',
  target: { type: 'metric', projectId: '00000000-0000-7000-8000-000000000000', metric: id },
  points: Array.from({ length: 20 }, (_, i) => ({
    date: day(i),
    value: value(i),
    status: 'Valid',
  })),
  recent: null,
  prior: null,
  change: null,
  trend: 'steady',
  tentative: false,
  fetch: null,
});

const A = { from: day(0), to: day(6) };
const B = { from: day(7), to: day(13) };

describe('comparePeriods', () => {
  it('averages each window and calls the direction by what is better', () => {
    const rows = comparePeriods(
      [
        metric('ForwardD1Retention', (i) => (i < 7 ? 0.2 : 0.25)),
        metric('ClientCrashRate15m', (i) => (i < 7 ? 1 : 2), 'percent', 'lower'),
      ],
      A,
      B,
    );
    const d1 = rows.find((r) => r.id === 'ForwardD1Retention')!;
    expect(d1.change).toBeCloseTo(0.25);
    expect(d1.direction).toBe('better');
    expect(rows.find((r) => r.id === 'ClientCrashRate15m')!.direction).toBe('worse');
  });

  it('compares revenue per day so unequal windows stay fair', () => {
    const rows = comparePeriods(
      [metric('DailyRevenue', () => 100, 'robux'), metric('DailyActiveUsers', () => 50, 'count')],
      { from: day(0), to: day(2) },
      { from: day(3), to: day(12) },
    );
    const revenue = rows.find((r) => r.id === 'DailyRevenue')!;
    expect(revenue.a).toBe(100);
    expect(revenue.b).toBe(100);
    expect(revenue.direction).toBe('level');
    expect(rows.find((r) => r.id === 'RevenuePerPlayer')!.a).toBe(2);
  });

  it('leaves a side empty when Roblox reported too few of its days', () => {
    const rows = comparePeriods([metric('DailyActiveUsers', () => 10, 'count')], A, {
      from: day(18),
      to: day(30),
    });
    expect(rows[0]!.b).toBeNull();
    expect(rows[0]!.direction).toBeNull();
    expect(compareHeadline(rows, { a: 'before', b: 'after' })).toMatch(/Not enough days/);
  });
});

describe('afterUpdate', () => {
  it('starts the day after the release and spans 7 days', () => {
    const w = afterUpdate('2026-10-05T18:00:00.000Z');
    expect(w).toEqual({ from: '2026-10-06', to: '2026-10-12' });
    expect(windowDays(w)).toBe(7);
  });
});

describe('compareHeadline', () => {
  it('names the biggest better and worse move', () => {
    const rows = comparePeriods(
      [
        metric('ForwardD1Retention', (i) => (i < 7 ? 0.2 : 0.3)),
        metric('AverageSessionLengthMinutes', (i) => (i < 7 ? 10 : 9), 'minutes'),
      ],
      A,
      B,
    );
    expect(compareHeadline(rows, { a: 'v1', b: 'v2' })).toBe(
      'From v1 to v2: ForwardD1Retention got better by 50%; AverageSessionLengthMinutes got worse by 10%.',
    );
  });
});
