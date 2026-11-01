import type { InsightBenchmarkDto, InsightMetricDto, InsightMetricId } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { shiftDay } from './game-metrics';
import {
  buildScorecard,
  scorecardHeadline,
  shareBeaten,
  standingText,
  verdictFor,
} from './scorecard';

const p = (percentile: string, value: number) => ({ percentile, value });

describe('shareBeaten', () => {
  const marks = [p('10', 0.1), p('25', 0.15), p('50', 0.2), p('75', 0.26), p('90', 0.32)];

  it('interpolates between percentiles where higher is better', () => {
    expect(shareBeaten(0.2, marks, 'higher')).toBe(50);
    expect(shareBeaten(0.29, marks, 'higher')).toBeCloseTo(82.5);
  });

  it('clamps at the marks Roblox gave and never claims more', () => {
    expect(shareBeaten(0.5, marks, 'higher')).toBe(90);
    expect(shareBeaten(0.01, marks, 'higher')).toBe(9);
  });

  it('flips for lower-is-better metrics when values rise with the percentile', () => {
    // Crash rate: 10% of games crash at or below 0.4, so 0.4 beats 90% of games.
    const crash = [p('10', 0.4), p('50', 1.1), p('90', 2)];
    expect(shareBeaten(0.4, crash, 'lower')).toBe(90);
    expect(shareBeaten(1.1, crash, 'lower')).toBe(50);
    expect(shareBeaten(3, crash, 'lower')).toBe(9);
  });

  it('reads a "higher percentile is better" ordering as the share beaten', () => {
    // Values fall as the percentile rises: Roblox ranked them by goodness.
    const crash = [p('50', 1.1), p('90', 0.5)];
    expect(shareBeaten(0.5, crash, 'lower')).toBe(90);
    expect(shareBeaten(2, crash, 'lower')).toBe(49);
  });

  it('works with just a median and a strong end', () => {
    const two = [p('50', 0.21), p('90', 0.32)];
    expect(shareBeaten(0.18, two, 'higher')).toBe(49);
    expect(shareBeaten(0.32, two, 'higher')).toBe(90);
  });

  it('returns null without usable marks', () => {
    expect(shareBeaten(1, [p('median', 1)], 'higher')).toBeNull();
  });
});

describe('words', () => {
  it('names the band and the light', () => {
    expect(standingText(92)).toBe('Top 10% of similar games');
    expect(standingText(60)).toBe('Top half of similar games');
    expect(standingText(10)).toBe('Bottom 25% of similar games');
    expect(verdictFor(60)).toBe('good');
    expect(verdictFor(40)).toBe('watch');
    expect(verdictFor(10)).toBe('fix');
  });
});

const day = (n: number) => shiftDay('2026-10-01', n);
const metric = (
  id: InsightMetricId,
  value: number,
  unit: InsightMetricDto['unit'] = 'share',
  better: 'higher' | 'lower' = 'higher',
  days = 28,
): InsightMetricDto => ({
  ref: `metric:p:${id}`,
  metric: id,
  label: id,
  description: '',
  unit,
  better,
  group: 'engagement',
  target: { type: 'metric', projectId: '00000000-0000-7000-8000-000000000000', metric: id },
  points: Array.from({ length: days }, (_, i) => ({ date: day(i), value, status: 'Valid' })),
  recent: value,
  prior: value,
  change: null,
  trend: 'steady',
  tentative: false,
  fetch: null,
});
const bench = (id: InsightMetricId, ...marks: [string, number][]): InsightBenchmarkDto => ({
  metric: id,
  label: id,
  percentiles: marks.map(([percentile, value]) => ({ percentile, value })),
  fetchedAt: '2026-10-29T00:00:00.000Z',
});
const format = (unit: InsightMetricDto['unit'], v: number) =>
  unit === 'share' ? `${Math.round(v * 100)}%` : `${Math.round(v)}`;

describe('buildScorecard', () => {
  it('says where each benchmarked metric stands, in plain words', () => {
    const rows = buildScorecard({
      metrics: [
        metric('DailyActiveUsers', 500, 'count'),
        metric('ForwardD1Retention', 0.18),
        metric('ClientCrashRate15m', 0.4, 'percent', 'lower'),
      ],
      benchmarks: [
        bench('ForwardD1Retention', ['50', 0.21], ['90', 0.32]),
        bench('ClientCrashRate15m', ['50', 1.1], ['10', 0.5]),
      ],
      format,
    });
    const d1 = rows.find((r) => r.metric.id === 'ForwardD1Retention')!;
    expect(d1.verdict).toBe('watch');
    expect(d1.line).toBe(
      'Came back the next day: 18% (most similar games: 21%). Bottom half of similar games. Room to improve.',
    );
    const crash = rows.find((r) => r.metric.id === 'ClientCrashRate15m')!;
    expect(crash.verdict).toBe('good');
    expect(crash.standing).toBe('Top 10% of similar games');
  });

  it('greys everything out for a tiny game instead of judging noise', () => {
    const rows = buildScorecard({
      metrics: [metric('DailyActiveUsers', 3, 'count'), metric('ForwardD1Retention', 0.5)],
      benchmarks: [bench('ForwardD1Retention', ['50', 0.21], ['90', 0.32])],
      format,
    });
    expect(rows[0]!.verdict).toBe('unknown');
    expect(rows[0]!.line).toContain('Too few players to compare yet');
  });

  it('says plainly when Roblox has no comparison or too few days', () => {
    const rows = buildScorecard({
      metrics: [
        metric('DailyActiveUsers', 500, 'count'),
        metric('ForwardD7Retention', 0.05),
        metric('AverageSessionLengthMinutes', 10, 'minutes', 'higher', 3),
      ],
      benchmarks: [],
      format,
    });
    expect(rows.find((r) => r.metric.id === 'ForwardD7Retention')!.line).toContain(
      'Roblox has no comparison',
    );
    expect(rows.find((r) => r.metric.id === 'AverageSessionLengthMinutes')!.line).toContain(
      'fewer than 7 days',
    );
  });

  it('derives Robux per paying player and never colours it', () => {
    const rows = buildScorecard({
      metrics: [
        metric('DailyActiveUsers', 1000, 'count'),
        metric('DailyRevenue', 500, 'robux'),
        metric('PayingUsersCVR', 0.02),
      ],
      benchmarks: [],
      format,
    });
    const arppu = rows.find((r) => r.metric.id === 'ARPPU')!;
    // 500 Robux / (2% of 1000 players) = 25 Robux per payer.
    expect(arppu.value).toBeCloseTo(25);
    expect(arppu.verdict).toBe('unknown');
  });
});

describe('scorecardHeadline', () => {
  it('points at the worst metric first', () => {
    const rows = buildScorecard({
      metrics: [metric('DailyActiveUsers', 500, 'count'), metric('ForwardD1Retention', 0.05)],
      benchmarks: [bench('ForwardD1Retention', ['25', 0.15], ['50', 0.21])],
      format,
    });
    expect(scorecardHeadline(rows)).toEqual({
      verdict: 'fix',
      text: 'Start with came back the next day: it trails most similar games.',
    });
  });
});
