import { describe, expect, it } from 'vitest';
import {
  anomalyImpact,
  detectDay,
  detectDecline,
  robustZ,
  type DailyPoint,
} from './anomaly-math.js';
import { addDays } from './time.js';

function series(values: number[], start = '2026-09-01'): DailyPoint[] {
  return values.map((value, i) => ({ day: addDays(start, i), value }));
}

describe('robust z-score', () => {
  it('scores against median and scaled MAD', () => {
    const scored = robustZ(20, [9, 10, 11, 10, 9, 11, 10]);
    expect(scored?.expected).toBe(10);
    // MAD = 1, so z = (20 - 10) / 1.4826.
    expect(scored?.z).toBeCloseTo(10 / 1.4826);
  });

  it('falls back to the mean absolute deviation, and gives up on flat history', () => {
    const scored = robustZ(50, [10, 10, 10, 10, 10, 12]);
    expect(scored?.expected).toBe(10);
    expect(scored?.z).toBeGreaterThan(3.5);
    expect(robustZ(50, [10, 10, 10])).toBeNull();
  });
});

describe('daily anomaly detection', () => {
  const steady = [100, 102, 98, 101, 99, 103, 97, 100, 101, 99, 102, 98, 100, 101, 99, 100];

  it('flags a spike and a drop with direction', () => {
    const spike = series([...steady, 160]);
    const day = spike.at(-1)!.day;
    const found = detectDay(spike, day);
    expect(found).toMatchObject({ day, value: 160, expected: 100, direction: 'up' });
    expect(found!.score).toBeGreaterThanOrEqual(3.5);
    expect(detectDay(series([...steady, 40]), day)?.direction).toBe('down');
  });

  it('ignores normal days and needs at least 14 history points', () => {
    const normal = series([...steady, 101]);
    expect(detectDay(normal, normal.at(-1)!.day)).toBeNull();
    const short = series([100, 101, 99, 100, 102, 98, 100, 101, 99, 100, 160]);
    expect(detectDay(short, short.at(-1)!.day)).toBeNull();
  });

  it('only compares with the 28 days before the target', () => {
    const month = [...steady, ...steady.slice(0, 12)];
    const old = series([...Array.from({ length: 30 }, () => 1000), ...month, 160]);
    const found = detectDay(old, old.at(-1)!.day);
    expect(found?.expected).toBe(100);
  });

  it('maps direction to impact through the metric direction', () => {
    expect(anomalyImpact('higher', 'up')).toBe('good');
    expect(anomalyImpact('higher', 'down')).toBe('bad');
    expect(anomalyImpact('lower', 'up')).toBe('bad');
    expect(anomalyImpact('lower', 'down')).toBe('good');
    expect(anomalyImpact('neutral', 'up')).toBe('neutral');
  });
});

describe('week-over-week decline', () => {
  const week = (v: number) => Array.from({ length: 7 }, () => v);

  it('flags a week whose average is 20% or more below the week before', () => {
    const points = series([...week(100), 80, 78, 82, 75, 70, 72, 74]);
    const found = detectDecline(points, points.at(-1)!.day);
    expect(found?.direction).toBe('down');
    expect(found?.expected).toBe(100);
    expect(found?.value).toBeCloseTo(75.857, 2);
    expect(found?.score).toBeCloseTo(-0.2414, 3);
  });

  it('ignores a small dip, one bad day, a rise and tiny games', () => {
    const dip = series([...week(100), ...week(85)]);
    expect(detectDecline(dip, dip.at(-1)!.day)).toBeNull();
    const oneDay = series([...week(100), 100, 100, 100, 100, 100, 100, 10]);
    expect(detectDecline(oneDay, oneDay.at(-1)!.day)).toBeNull();
    const rise = series([...week(100), ...week(150)]);
    expect(detectDecline(rise, rise.at(-1)!.day)).toBeNull();
    const tiny = series([...week(4), ...week(1)]);
    expect(detectDecline(tiny, tiny.at(-1)!.day)).toBeNull();
  });

  it('gives no verdict when a day is missing from either week', () => {
    const points = series([...week(100), ...week(50)]);
    const gap = points.filter((_, i) => i !== 3);
    expect(detectDecline(gap, points.at(-1)!.day)).toBeNull();
    expect(detectDecline(points.slice(1), points.at(-1)!.day)).toBeNull();
  });
});
