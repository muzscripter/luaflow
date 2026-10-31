import { describe, expect, it } from 'vitest';
import {
  assemblePeriodSummary,
  periodRange,
  periodSummaryQueries,
  PERIOD_SUMMARY_METRICS,
} from './period-summary.js';
import type { QueryResultDto } from '@luaflow/contracts';

describe('periodRange', () => {
  it('returns seven complete UTC days ending yesterday for a week', () => {
    const asOf = new Date('2026-10-28T15:00:00.000Z');
    expect(periodRange('week', asOf)).toEqual({ from: '2026-10-21', to: '2026-10-27' });
  });

  it('returns thirty complete UTC days for a month', () => {
    const asOf = new Date('2026-10-28T00:00:00.000Z');
    expect(periodRange('month', asOf)).toEqual({ from: '2026-09-28', to: '2026-10-27' });
  });
});

describe('periodSummaryQueries', () => {
  it('covers the key metrics with an optional prior-period compare', () => {
    const { range, prior, queries } = periodSummaryQueries({
      projectId: '00000000-0000-7000-8000-000000000001',
      period: 'week',
      compare: true,
      split: 'none',
      asOf: new Date('2026-10-28T12:00:00.000Z'),
    });
    expect(range).toEqual({ from: '2026-10-21', to: '2026-10-27' });
    expect(prior).toEqual({ from: '2026-10-14', to: '2026-10-20' });
    expect(queries.map((q) => q.metricId)).toEqual(PERIOD_SUMMARY_METRICS.map((m) => m.id));
    expect(queries[0]?.query.compare).toBe('previous_period');
    expect(queries[0]?.query.split).toBe('none');
  });

  it('can split by build without inventing numbers', () => {
    const { queries } = periodSummaryQueries({
      projectId: '00000000-0000-7000-8000-000000000001',
      period: 'month',
      compare: false,
      split: 'build',
      asOf: new Date('2026-10-28T12:00:00.000Z'),
    });
    expect(queries[0]?.query.split).toBe('build');
    expect(queries[0]?.query.compare).toBe('none');
  });
});

describe('assemblePeriodSummary', () => {
  it('sums count metrics and averages shares from tool results only', () => {
    const dau: QueryResultDto = {
      metric: {
        id: 'DailyActiveUsers',
        label: 'Daily active users',
        source: 'roblox',
        unit: 'count',
        better: 'higher',
        group: 'engagement',
        definition: 'test',
        needsEvent: false,
        splits: [],
      },
      series: [
        {
          key: '',
          label: 'Total',
          points: [
            { t: '2026-10-21T00:00:00.000Z', value: 100, status: 'Valid' },
            { t: '2026-10-22T00:00:00.000Z', value: 200, status: 'Valid' },
          ],
          total: 300,
        },
      ],
      compare: [
        {
          key: '',
          label: 'Total',
          points: [
            { t: '2026-10-14T00:00:00.000Z', value: 50, status: 'Valid' },
            { t: '2026-10-15T00:00:00.000Z', value: 50, status: 'Valid' },
          ],
          total: 100,
        },
      ],
      meta: {
        source: 'roblox',
        freshAt: '2026-10-28T00:00:00.000Z',
        tentative: false,
        isDemo: false,
        emptyReason: null,
        notes: [],
      },
    };
    const summary = assemblePeriodSummary(
      {
        projectId: '00000000-0000-7000-8000-000000000001',
        period: 'week',
        compare: true,
        split: 'none',
        asOf: new Date('2026-10-28T12:00:00.000Z'),
      },
      [{ metricId: 'DailyActiveUsers', label: 'DAU', result: dau }],
    );
    expect(summary.metrics[0]?.value).toBe(300);
    expect(summary.metrics[0]?.previous).toBe(100);
    expect(summary.metrics[0]?.change).toBe(2);
    expect(summary.metrics[0]?.source).toBe('roblox');
  });
});
