import type { InsightMetricDto, InsightMetricId } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { shiftDay } from './game-metrics';
import { moneyChanges } from './money-change';

const metric = (id: InsightMetricId, unit: InsightMetricDto['unit'], values: number[]) =>
  ({
    metric: id,
    unit,
    points: values.map((value, i) => ({
      date: shiftDay('2026-08-01', i),
      value,
      status: 'Valid',
    })),
  }) as unknown as InsightMetricDto;

const days = (n: number, value: number) => Array.from({ length: n }, () => value);
const NONE = { revenue: null, payers: null, conversion: null, arppu: null };

describe('moneyChanges', () => {
  it('compares the last 28 days with the 28 before', () => {
    const changes = moneyChanges([
      metric('DailyRevenue', 'robux', [...days(28, 100), ...days(28, 150)]),
      metric('DailyActiveUsers', 'count', days(56, 1000)),
      metric('PayingUsersCVR', 'share', [...days(28, 0.02), ...days(28, 0.03)]),
    ]);
    expect(changes.revenue).toBeCloseTo(0.5);
    expect(changes.conversion).toBeCloseTo(0.5);
    expect(changes.payers).toBeCloseTo(0.5);
    // 1.5x revenue from 1.5x as many buyers: Robux per buyer is flat.
    expect(changes.arppu).toBeCloseTo(0);
  });

  it('makes no claim when the earlier window is mostly missing', () => {
    const changes = moneyChanges([
      metric('DailyRevenue', 'robux', [...days(10, 100), ...days(28, 150)]),
      metric('DailyActiveUsers', 'count', days(38, 1000)),
      metric('PayingUsersCVR', 'share', days(38, 0.02)),
    ]);
    expect(changes).toEqual(NONE);
  });

  it('has nothing for metrics Roblox did not return', () => {
    expect(moneyChanges([])).toEqual(NONE);
  });
});

describe('moneyChanges coverage and units', () => {
  it('makes no claim when the current window is mostly missing', () => {
    const sparse = metric('DailyRevenue', 'robux', [...days(28, 100), ...days(28, 150)]);
    // Drop most of the last 28 days: recent gaps would otherwise lower the total.
    sparse.points = sparse.points.filter((_, i) => i < 28 || i % 4 === 0);
    const changes = moneyChanges([
      sparse,
      metric('DailyActiveUsers', 'count', days(56, 1000)),
      metric('PayingUsersCVR', 'share', days(56, 0.02)),
    ]);
    expect(changes.revenue).toBeNull();
  });

  it('reads a share by its unit, not by its size', () => {
    // Whole-number percent shares (2 -> 3) are fractions only when the unit says share.
    const changes = moneyChanges([
      metric('DailyActiveUsers', 'count', days(56, 1000)),
      metric('PayingUsersCVR', 'share', [...days(28, 2), ...days(28, 3)]),
    ]);
    expect(changes.payers).toBeCloseTo(0.5);
    const raw = moneyChanges([
      metric('DailyActiveUsers', 'count', days(56, 1000)),
      metric('PayingUsersCVR', 'count', [...days(28, 0.5), ...days(28, 1.5)]),
    ]);
    // Not a share: 0.5 -> 1.5 stays as given (x3), never divided by 100.
    expect(raw.payers).toBeCloseTo(2);
  });
});
