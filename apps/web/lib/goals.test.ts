import type { InsightBenchmarkDto, InsightMetricDto, InsightMetricId } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { shiftDay } from './game-metrics';
import { readGoal, slopePerDay, suggestGoals, targetFromInput } from './goals';

const end = '2026-10-28';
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
  points: Array.from({ length: 28 }, (_, i) => ({
    date: shiftDay(end, i - 27),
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
const bench = (id: InsightMetricId, ...marks: [string, number][]): InsightBenchmarkDto => ({
  metric: id,
  label: id,
  percentiles: marks.map(([percentile, value]) => ({ percentile, value })),
  fetchedAt: '2026-10-28T00:00:00.000Z',
});
const format = (v: number) => `${Math.round(v * 1000) / 10}%`;
const D1 = bench('ForwardD1Retention', ['25', 0.15], ['50', 0.2], ['75', 0.26], ['90', 0.32]);

describe('slopePerDay', () => {
  it('reads a steady climb', () => {
    const m = metric('DailyActiveUsers', (i) => 100 + 2 * i, 'count');
    expect(slopePerDay(m.points)).toBeCloseTo(2);
  });
});

describe('readGoal', () => {
  const flat = metric('ForwardD1Retention', () => 0.2);

  it('calls a goal the pace already reaches Reachable', () => {
    const rising = metric('ForwardD1Retention', (i) => 0.18 + i * 0.001);
    const r = readGoal({
      metric: rising,
      benchmark: D1,
      target: 0.22,
      deadline: shiftDay(end, 30),
      end,
      format,
    })!;
    expect(r.label).toBe('reachable');
    expect(r.behind).toBe(false);
    expect(r.why).toMatch(/At the current pace, about/);
  });

  it('calls a modest move, or one similar games make, a Stretch and flags it behind pace', () => {
    const r = readGoal({
      metric: flat,
      benchmark: D1,
      target: 0.26,
      deadline: shiftDay(end, 60),
      end,
      format,
    })!;
    expect(r.label).toBe('stretch');
    expect(r.behind).toBe(true);
    expect(r.why).toMatch(/solid update/);
  });

  it('calls the top 10% of similar games a big change and says what it takes', () => {
    const r = readGoal({
      metric: flat,
      benchmark: D1,
      target: 0.35,
      deadline: shiftDay(end, 60),
      end,
      format,
    })!;
    expect(r.label).toBe('big');
    expect(r.why).toMatch(/top 10%.*core loop/);
  });

  it('uses the size of the move without a benchmark', () => {
    const dau = metric('DailyActiveUsers', () => 100, 'count');
    const f = (v: number) => String(Math.round(v));
    expect(
      readGoal({
        metric: dau,
        benchmark: undefined,
        target: 120,
        deadline: shiftDay(end, 30),
        end,
        format: f,
      })!.label,
    ).toBe('stretch');
    const big = readGoal({
      metric: dau,
      benchmark: undefined,
      target: 300,
      deadline: shiftDay(end, 30),
      end,
      format: f,
    })!;
    expect(big.label).toBe('big');
    expect(big.why).toContain('3.0× today');
  });

  it('handles lower-is-better metrics and goals already met', () => {
    const crash = metric('ClientCrashRate15m', () => 1, 'percent', 'lower');
    const f = (v: number) => `${v}%`;
    expect(
      readGoal({
        metric: crash,
        benchmark: undefined,
        target: 1.2,
        deadline: shiftDay(end, 30),
        end,
        format: f,
      })!.met,
    ).toBe(true);
    expect(
      readGoal({
        metric: crash,
        benchmark: undefined,
        target: 0.9,
        deadline: shiftDay(end, 30),
        end,
        format: f,
      })!.label,
    ).toBe('stretch');
  });
});

describe('suggestGoals', () => {
  it('suggests one goal per label from the pace and the benchmark marks', () => {
    const s = suggestGoals(
      metric('ForwardD1Retention', () => 0.2),
      D1,
      end,
    );
    expect(s.map((g) => g.label)).toEqual(['reachable', 'stretch', 'big']);
    expect(s.map((g) => g.target)).toEqual([0.2, 0.26, 0.32]);
    expect(s[0]!.deadline).toBe(shiftDay(end, 60));
  });
});

describe('targetFromInput', () => {
  it('turns a typed percentage into the stored share', () => {
    expect(
      targetFromInput(
        metric('ForwardD1Retention', () => 0.2),
        25,
      ),
    ).toBe(0.25);
    expect(
      targetFromInput(
        metric('ForwardD1Retention', () => 20),
        25,
      ),
    ).toBe(25);
  });
});
