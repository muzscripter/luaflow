import { AppError } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { bucketEdges, bucketIndex, bucketRanges } from './distribution-math.js';
import { likeLiteral, matchesName, nameMatch } from './event-match.js';
import { parseProduct } from './products-math.js';
import { cohortValues, weightedAverage } from './retention-math.js';
import { ZERO, assembleSeries, metricValue, type ComponentRow } from './sdk-math.js';
import {
  addDays,
  assertRange,
  bucketStarts,
  daysInRange,
  instantRange,
  previousPeriod,
} from './time.js';

describe('time buckets', () => {
  it('builds aligned UTC day and hour buckets over a half-open range', () => {
    const { start, end } = instantRange('2026-10-01', '2026-10-03');
    expect(bucketStarts(start, end, 'day').map((d) => d.toISOString())).toEqual([
      '2026-10-01T00:00:00.000Z',
      '2026-10-02T00:00:00.000Z',
      '2026-10-03T00:00:00.000Z',
    ]);
    expect(bucketStarts(start, end, 'hour')).toHaveLength(72);
    expect(
      bucketStarts(new Date('2026-10-01T10:30:00Z'), new Date('2026-10-01T12:00:00Z'), 'hour'),
    ).toHaveLength(2);
  });

  it('shifts the previous period back by the range length', () => {
    expect(daysInRange('2026-10-01', '2026-10-07')).toBe(7);
    expect(previousPeriod('2026-10-08', '2026-10-14')).toEqual({
      from: '2026-10-01',
      to: '2026-10-07',
    });
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('refuses long hourly ranges and reversed ranges', () => {
    expect(() => assertRange('2026-10-01', '2026-10-20', 'hour')).toThrow(AppError);
    expect(() => assertRange('2026-10-01', '2026-10-14', 'hour')).not.toThrow();
    expect(() => assertRange('2026-10-02', '2026-10-01')).toThrow(AppError);
    expect(() => assertRange('2024-01-01', '2026-10-01')).toThrow(AppError);
  });
});

describe('event name matching', () => {
  it('matches exact names, ":*" prefixes and hierarchical children', () => {
    expect(matchesName(nameMatch('Quest:Complete'), 'Quest:Complete')).toBe(true);
    expect(matchesName(nameMatch('Quest:Complete'), 'Quest:Complete:Q1')).toBe(false);
    expect(matchesName(nameMatch('Quest:*'), 'Quest:Complete:Q1')).toBe(true);
    expect(matchesName(nameMatch('Quest:*'), 'Quest')).toBe(false);
    expect(matchesName(nameMatch('Quest:*'), 'Questline:A')).toBe(false);
    expect(matchesName(nameMatch('Quest', true), 'Quest')).toBe(true);
    expect(matchesName(nameMatch('Quest', true), 'Quest:Complete')).toBe(true);
    expect(matchesName(nameMatch('Quest', true), 'Questline')).toBe(false);
  });

  it('escapes LIKE wildcards', () => {
    expect(likeLiteral('50%_off\\x')).toBe('50\\%\\_off\\\\x');
  });
});

describe('SDK series assembly', () => {
  const row = (t: number | null, key: string, extra: Partial<ComponentRow>): ComponentRow => ({
    ...ZERO,
    t,
    key,
    ...extra,
  });

  it('computes ratios with null when there is nothing to divide by', () => {
    expect(metricValue('sdk.payer_conversion', { ...ZERO, users: 4, payers: 1 })).toBe(0.25);
    expect(metricValue('sdk.payer_conversion', ZERO)).toBeNull();
    expect(
      metricValue('sdk.avg_session_seconds', { ...ZERO, sessionEnds: 2, sessionSeconds: 90 }),
    ).toBe(45);
    expect(metricValue('sdk.active_users', ZERO)).toBe(0);
  });

  it('fills missing buckets and takes totals from the whole-range row', () => {
    const buckets = bucketStarts(
      new Date('2026-10-01T00:00:00Z'),
      new Date('2026-10-04T00:00:00Z'),
      'day',
    );
    const day1 = Date.parse('2026-10-01T00:00:00Z');
    const day3 = Date.parse('2026-10-03T00:00:00Z');
    const rows = [
      row(day1, 'all', { users: 3, revenue: 30 }),
      row(day3, 'all', { users: 2, revenue: 0 }),
      row(null, 'all', { users: 4, revenue: 30 }),
    ];
    const [active] = assembleSeries(
      'sdk.active_users',
      rows,
      [{ key: 'all', label: 'A' }],
      buckets,
    );
    expect(active?.points.map((p) => p.value)).toEqual([3, 0, 2]);
    expect(active?.total).toBe(4);
    const [arpdau] = assembleSeries(
      'sdk.arpdau_robux',
      rows,
      [{ key: 'all', label: 'A' }],
      buckets,
    );
    expect(arpdau?.points.map((p) => p.value)).toEqual([10, null, 0]);
    expect(arpdau?.total).toBe(6);
  });
});

describe('distribution buckets', () => {
  it('uses whole-number edges for counts and never more buckets than values', () => {
    expect(bucketEdges(1, 3, 3, 12, true)).toEqual([1, 2, 3]);
    expect(bucketRanges([1, 2, 3], 3, true)).toEqual([
      { min: 1, max: 1 },
      { min: 2, max: 2 },
      { min: 3, max: 3 },
    ]);
    const edges = bucketEdges(0, 99, 5000, 10, true);
    expect(edges).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90]);
    expect(bucketRanges(edges, 5000, true).at(-1)).toEqual({ min: 90, max: 5000 });
  });

  it('caps equal-width ranges at p99 and puts the tail in the last bucket', () => {
    const edges = bucketEdges(0, 10, 1000, 5, false);
    expect(edges).toEqual([0, 2, 4, 6, 8]);
    expect(bucketIndex(edges, 999)).toBe(4);
    expect(bucketIndex(edges, 3.9)).toBe(1);
    expect(bucketEdges(5, 5, 5, 8, false)).toEqual([5]);
    expect(bucketEdges(7, 7, 7, 8, true)).toEqual([7]);
  });
});

describe('retention cohorts', () => {
  const base = {
    sizes: new Map([
      ['2026-10-01', 10],
      ['2026-10-02', 30],
    ]),
    offsets: [
      { cohortDay: '2026-10-01', offset: 0, users: 10, robux: 100, playtime: 1000 },
      { cohortDay: '2026-10-01', offset: 1, users: 4, robux: 50, playtime: 400 },
      { cohortDay: '2026-10-02', offset: 0, users: 30, robux: 0, playtime: 3000 },
      { cohortDay: '2026-10-02', offset: 1, users: 6, robux: 30, playtime: 600 },
    ],
    lastOffsets: [
      { cohortDay: '2026-10-01', lastOffset: 0, players: 5 },
      { cohortDay: '2026-10-01', lastOffset: 2, players: 5 },
      { cohortDay: '2026-10-02', lastOffset: 0, players: 30 },
    ],
    days: [1, 2],
    today: '2026-10-03',
  };

  it('computes classic, rolling and cumulative values and nulls days not reached', () => {
    const classic = cohortValues({ ...base, metric: 'retention', rolling: false });
    expect(classic.map((c) => c.values)).toEqual([
      [0.4, 0],
      [0.2, null],
    ]);
    const rolling = cohortValues({ ...base, metric: 'retention', rolling: true });
    expect(rolling.map((c) => c.values)).toEqual([
      [0.5, 0.5],
      [0, null],
    ]);
    const revenue = cohortValues({ ...base, metric: 'revenue_per_user', rolling: false });
    expect(revenue.map((c) => c.values)).toEqual([
      [15, 15],
      [1, null],
    ]);
  });

  it('weights the average by cohort size over cohorts that reached the day', () => {
    const classic = cohortValues({ ...base, metric: 'retention', rolling: false });
    const [d1, d2] = weightedAverage(classic, 2);
    expect(d1).toBeCloseTo((0.4 * 10 + 0.2 * 30) / 40);
    expect(d2).toBe(0);
  });
});

describe('product names', () => {
  it('reads game passes, developer products and others', () => {
    expect(parseProduct('GamePass:123')).toEqual({ productType: 'gamepass', productId: '123' });
    expect(parseProduct('DevProduct:456')).toEqual({ productType: 'devproduct', productId: '456' });
    expect(parseProduct('Subscription:EXP-1')).toEqual({
      productType: 'subscription',
      productId: 'EXP-1',
    });
    expect(parseProduct('Coins')).toEqual({ productType: 'other', productId: null });
  });
});
