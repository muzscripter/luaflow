import type { QueryResultDto, SeriesDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { resultChange } from './result-change';

const series = (values: (number | null)[]): SeriesDto => ({
  key: 'all',
  label: 'All',
  total: null,
  points: values.map((value, i) => ({
    t: new Date(Date.UTC(2026, 7, 1 + i)).toISOString(),
    value,
    status: 'Valid',
  })),
});
const nulls = (n: number): null[] => Array.from({ length: n }, () => null);
const fill = (n: number, v: number) => Array.from({ length: n }, () => v);

const result = (now: (number | null)[], before: (number | null)[]) =>
  ({
    metric: { id: 'DailyRevenue', unit: 'robux', better: 'higher', aggregation: 'sum' },
    series: [series(now)],
    compare: [series(before)],
  }) as unknown as QueryResultDto;

describe('resultChange', () => {
  it('compares full windows', () => {
    expect(resultChange(result(fill(30, 150), fill(30, 100)))).toBeCloseTo(0.5);
  });

  it('makes no claim when the earlier window is partly stored', () => {
    expect(resultChange(result(fill(30, 100), [...nulls(25), ...fill(5, 100)]))).toBeNull();
  });

  it('makes no claim when the current window is partly stored', () => {
    expect(resultChange(result([...fill(10, 100), ...nulls(20)], fill(30, 100)))).toBeNull();
  });

  it('is null without a comparison', () => {
    expect(resultChange({ ...result(fill(3, 1), fill(3, 1)), compare: null })).toBeNull();
  });
});
