import type { SeriesDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import {
  OTHER_COLOR,
  SERIES_COLORS,
  SINGLE_COLOR,
  addDays,
  anomalyWindow,
  biggestDrop,
  funnelRunMessage,
  bucketLabel,
  dashboardKey,
  dayCount,
  exploreHref,
  formatAxisValue,
  formatDelta,
  formatDuration,
  formatMetricValue,
  formatWindow,
  groupMetrics,
  heatAlpha,
  isAdditive,
  isDay,
  isTentative,
  isValidStepName,
  packWidgets,
  previousPeriod,
  resolveRange,
  seriesTotal,
  shapeSeries,
  sortProducts,
  stackedMax,
} from './analytics-format';

// 2026-10-27 15:30 UTC
const NOW = Date.UTC(2026, 9, 27, 15, 30);

describe('date ranges', () => {
  it('counts presets back from yesterday by default', () => {
    expect(resolveRange({ preset: '7d', from: '', to: '', includeToday: false }, NOW)).toEqual({
      from: '2026-10-20',
      to: '2026-10-26',
    });
    expect(resolveRange({ preset: '30d', from: '', to: '', includeToday: false }, NOW)).toEqual({
      from: '2026-09-27',
      to: '2026-10-26',
    });
  });
  it('ends on today when the current day is included', () => {
    expect(resolveRange({ preset: '14d', from: '', to: '', includeToday: true }, NOW)).toEqual({
      from: '2026-10-14',
      to: '2026-10-27',
    });
  });
  it('uses and orders a custom range, ignoring includeToday', () => {
    expect(
      resolveRange(
        { preset: 'custom', from: '2026-10-10', to: '2026-10-01', includeToday: true },
        NOW,
      ),
    ).toEqual({ from: '2026-10-01', to: '2026-10-10' });
  });
  it('falls back when a custom day is not a date', () => {
    expect(
      resolveRange({ preset: 'custom', from: 'nope', to: '2026-13-40', includeToday: false }, NOW),
    ).toEqual({ from: '2026-10-20', to: '2026-10-26' });
  });
  it('handles month and year edges in UTC', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayCount({ from: '2026-10-20', to: '2026-10-26' })).toBe(7);
    expect(previousPeriod({ from: '2026-10-20', to: '2026-10-26' })).toEqual({
      from: '2026-10-13',
      to: '2026-10-19',
    });
    expect(isDay('2026-10-27')).toBe(true);
    expect(isDay('27/10/2026')).toBe(false);
  });
  it('labels buckets in UTC', () => {
    expect(bucketLabel('2026-10-21T00:00:00.000Z', 'day')).toBe('Oct 21');
    expect(bucketLabel('2026-10-21T14:00:00.000Z', 'hour')).toBe('14:00');
    expect(bucketLabel('2026-10-21', 'day')).toBe('Oct 21');
  });
});

describe('formatting by unit', () => {
  it('formats each unit', () => {
    expect(formatMetricValue('count', 12345)).toBe('12,345');
    expect(formatMetricValue('count', 1.234)).toBe('1.23');
    expect(formatMetricValue('share', 0.2346)).toBe('23.5%');
    expect(formatMetricValue('share', 23.46)).toBe('23.5%');
    expect(formatMetricValue('percent', 3.456)).toBe('3.46%');
    expect(formatMetricValue('seconds', 252)).toBe('4m 12s');
    expect(formatMetricValue('seconds', 45)).toBe('45s');
    expect(formatMetricValue('minutes', 12.5)).toBe('12m 30s');
    expect(formatMetricValue('robux', 1234.6)).toBe('1,235 Robux');
    expect(formatMetricValue('robux', null)).toBe('—');
  });
  it('formats durations over an hour', () => {
    expect(formatDuration(3780)).toBe('1h 03m');
  });
  it('shortens axis ticks', () => {
    expect(formatAxisValue('share', 0.25)).toBe('25%');
    expect(formatAxisValue('count', 25_000)).toBe('25K');
    expect(formatAxisValue('seconds', 120)).toBe('2m');
  });
  it('computes period changes', () => {
    expect(formatDelta(110, 100)).toBe('+10.0%');
    expect(formatDelta(90, 100)).toBe('−10.0%');
    expect(formatDelta(90, 0)).toBeNull();
    expect(formatDelta(null, 10)).toBeNull();
  });
});

const point = (
  t: string,
  value: number | null,
  status: SeriesDto['points'][number]['status'] = null,
) => ({
  t,
  value,
  status,
});

describe('additivity', () => {
  it('sums counts and revenue but not averages', () => {
    expect(isAdditive({ id: 'sdk.revenue_robux', unit: 'robux' })).toBe(true);
    expect(isAdditive({ id: 'AverageRevenuePerPayingUser', unit: 'robux' })).toBe(false);
    expect(isAdditive({ id: 'sdk.arppu_robux', unit: 'robux' })).toBe(false);
    expect(isAdditive({ id: 'sdk.payer_conversion', unit: 'share' })).toBe(false);
    expect(isAdditive({ id: 'sdk.sessions', unit: 'count' })).toBe(true);
  });
});

describe('chart shaping', () => {
  const d1 = '2026-10-20T00:00:00.000Z';
  const d2 = '2026-10-21T00:00:00.000Z';
  const d3 = '2026-10-22T00:00:00.000Z';

  it('aligns split series on timestamps and fills gaps with null', () => {
    const shaped = shapeSeries(
      [
        { key: 'desktop', label: 'Desktop', points: [point(d1, 1), point(d2, 2)], total: 3 },
        { key: 'mobile', label: 'Mobile', points: [point(d2, 5), point(d3, 6)], total: 11 },
        { key: 'Other', label: 'Other', points: [point(d1, 1)], total: 1 },
      ],
      'day',
    );
    expect(shaped.labels).toEqual(['Oct 20', 'Oct 21', 'Oct 22']);
    expect(shaped.series[0]?.values).toEqual([1, 2, null]);
    expect(shaped.series[1]?.values).toEqual([null, 5, 6]);
    expect(shaped.series.map((s) => s.color)).toEqual([
      SERIES_COLORS[0],
      SERIES_COLORS[1],
      OTHER_COLOR,
    ]);
  });

  it('uses the accent for one series, marks projected days and overlays the previous period', () => {
    const shaped = shapeSeries(
      [
        {
          key: 'all',
          label: 'All',
          points: [point(d1, 1, 'Valid'), point(d2, 2, 'Projected')],
          total: 3,
        },
      ],
      'day',
      [
        {
          key: 'all',
          label: 'All',
          points: [point('2026-10-18T00:00:00.000Z', 4), point('2026-10-19T00:00:00.000Z', 5)],
          total: 9,
        },
      ],
    );
    expect(shaped.series[0]?.color).toBe(SINGLE_COLOR);
    expect(shaped.tentative).toEqual([false, true]);
    expect(shaped.series[1]).toMatchObject({
      compare: true,
      values: [4, 5],
      label: 'All (previous period)',
    });
    expect(
      isTentative([
        {
          key: 'a',
          label: 'a',
          points: [point(d1, 1, 'NotStatisticallySignificant')],
          total: null,
        },
      ]),
    ).toBe(true);
  });

  it('sums a series without a total and finds the stacked maximum', () => {
    expect(
      seriesTotal({ total: null, points: [point(d1, 2), point(d2, null), point(d3, 3)] }),
    ).toBe(5);
    expect(seriesTotal({ total: 7, points: [] })).toBe(7);
    expect(seriesTotal({ total: null, points: [point(d1, null)] })).toBeNull();
    expect(
      stackedMax([
        { key: 'a', label: 'a', color: '', total: null, values: [1, 4] },
        { key: 'b', label: 'b', color: '', total: null, values: [2, 1] },
        { key: 'c', label: 'c', color: '', total: null, values: [100, 100], compare: true },
      ]),
    ).toBe(5);
  });

  it('shades heat cells on one scale', () => {
    expect(heatAlpha(null, 1)).toBe(0);
    expect(heatAlpha(0, 1)).toBe(0.08);
    expect(heatAlpha(1, 1)).toBe(0.7);
    expect(heatAlpha(2, 1)).toBe(0.7);
  });

  it('describes a finished funnel run', () => {
    expect(funnelRunMessage([{ steps: [{ users: 0 }, { users: 0 }] }])).toEqual({
      empty: true,
      message: 'No player reached the first step in this range.',
    });
    expect(funnelRunMessage([{ steps: [{ users: 4 }, { users: 1 }] }])).toEqual({
      empty: false,
      message: 'Funnel ran. 4 players reached step 1, and 1 reached the last step.',
    });
  });

  it('finds the biggest funnel drop after step 1', () => {
    expect(
      biggestDrop([{ dropOff: 0.9 }, { dropOff: 0.2 }, { dropOff: 0.5 }, { dropOff: 0.1 }]),
    ).toBe(2);
    expect(biggestDrop([{ dropOff: 0 }])).toBeNull();
  });
});

describe('catalog, products and links', () => {
  it('groups metrics in a fixed order with SDK metrics first', () => {
    const metric = (
      id: string,
      group: 'engagement' | 'monetization',
      source: 'sdk' | 'roblox',
      label: string,
    ) =>
      ({
        id,
        group,
        source,
        label,
        unit: 'count',
        better: 'higher',
        definition: '',
        needsEvent: false,
        splits: [],
      }) as never;
    const groups = groupMetrics([
      metric('DailyRevenue', 'monetization', 'roblox', 'Daily revenue'),
      metric('DailyActiveUsers', 'engagement', 'roblox', 'Daily active users'),
      metric('sdk.active_users', 'engagement', 'sdk', 'Active users'),
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Engagement', 'Monetization']);
    expect(groups[0]?.metrics.map((m) => m.id)).toEqual(['sdk.active_users', 'DailyActiveUsers']);
  });

  it('sorts products with nulls last when descending', () => {
    const p = (name: string, robux: number, conversion: number | null) =>
      ({ name, robux, conversion, purchases: 0, buyers: 0, revenueShare: 0 }) as never;
    const list = [p('b', 10, null), p('a', 30, 0.1), p('c', 20, 0.2)];
    expect(sortProducts(list, 'robux', 'desc').map((x: { name: string }) => x.name)).toEqual([
      'a',
      'c',
      'b',
    ]);
    expect(sortProducts(list, 'conversion', 'desc').map((x: { name: string }) => x.name)).toEqual([
      'c',
      'a',
      'b',
    ]);
    expect(sortProducts(list, 'name', 'asc').map((x: { name: string }) => x.name)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('builds prefilled Explore links and anomaly windows', () => {
    expect(
      exploreHref('/app/s/experiences/p', {
        metric: 'DailyRevenue',
        from: '2026-10-01',
        to: '2026-10-14',
      }),
    ).toBe('/app/s/experiences/p/explore/events?metric=DailyRevenue&from=2026-10-01&to=2026-10-14');
    expect(anomalyWindow('2026-10-26', NOW)).toEqual({ from: '2026-10-16', to: '2026-10-27' });
    expect(anomalyWindow('2026-10-10', NOW)).toEqual({ from: '2026-09-30', to: '2026-10-13' });
  });

  it('packs widgets into 12-column rows', () => {
    const packed = packWidgets([
      { id: 'a', x: 5, y: 9, w: 6 },
      { id: 'b', x: 0, y: 0, w: 8 },
      { id: 'c', x: 0, y: 0, w: 4 },
      { id: 'd', x: 0, y: 0, w: 20 },
    ]);
    expect(packed.map(({ x, y, w }) => [x, y, w])).toEqual([
      [0, 0, 6],
      [0, 1, 8],
      [8, 1, 4],
      [0, 2, 12],
    ]);
    expect(dashboardKey({ id: 'x', name: 'Mine', predefined: false })).toBe('x');
    expect(dashboardKey({ id: 'x', name: 'Overview & IAP', predefined: true })).toBe(
      'builtin-overview-iap',
    );
  });

  it('validates funnel step names like ingest does', () => {
    expect(isValidStepName('Shop:Open')).toBe(true);
    expect(isValidStepName('Shop:*')).toBe(true);
    expect(isValidStepName('Shop::Open')).toBe(false);
    expect(isValidStepName('')).toBe(false);
    expect(isValidStepName('Shop:Open:*:x')).toBe(false);
    expect(formatWindow(24)).toBe('1 d');
    expect(formatWindow(6)).toBe('6 h');
  });
});
