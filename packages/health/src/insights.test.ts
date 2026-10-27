import { describe, expect, it } from 'vitest';
import { compareAroundRelease, direction, formatValue, metricInfo, summarize } from './insights.js';

const days = (from: string, values: number[], status: 'Valid' | 'Projected' | null = 'Valid') =>
  values.map((value, index) => ({
    date: new Date(Date.parse(`${from}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10),
    value,
    status,
  }));

describe('insights', () => {
  const crash = metricInfo('ClientCrashRate15m')!;
  const dau = metricInfo('DailyActiveUsers')!;

  it('reads direction against what is good for the metric', () => {
    expect(direction(0.3, 'lower')).toBe('worse');
    expect(direction(0.3, 'higher')).toBe('better');
    expect(direction(0.01, 'higher')).toBe('steady');
    expect(direction(null, 'higher')).toBe('unknown');
  });

  it('compares the days around a release, skipping the release day, without claiming a cause', () => {
    const points = [
      ...days('2026-10-13', [1, 1, 1, 1, 1, 1, 1]),
      ...days('2026-10-20', [9]),
      ...days('2026-10-21', [1.5, 1.5, 1.5]),
    ];
    const row = compareAroundRelease(crash, 'p1', points, '2026-10-20', 7, 'Halloween');
    expect(row).toMatchObject({
      before: 1,
      after: 1.5,
      verdict: 'worse',
      daysBefore: 7,
      daysAfter: 3,
    });
    expect(row.change).toBeCloseTo(0.5);
    expect(row.statement).toContain('rose 50%');
    expect(row.statement).toContain('timing, not a cause');
    expect(row.ref).toBe('metric:p1:ClientCrashRate15m');
  });

  it('waits for three days on each side and flags provisional days', () => {
    const short = compareAroundRelease(
      dau,
      'p1',
      days('2026-10-18', [100, 100, 100, 100, 90]),
      '2026-10-21',
      7,
      'R',
    );
    expect(short.verdict).toBe('not_enough_data');
    const projected = compareAroundRelease(
      dau,
      'p1',
      [...days('2026-10-15', [100, 100, 100]), ...days('2026-10-19', [99, 101, 100], 'Projected')],
      '2026-10-18',
      7,
      'R',
    );
    expect(projected).toMatchObject({ verdict: 'steady', tentative: true });
    expect(projected.statement).toContain('provisional');
  });

  it('summarizes the last week against the one before', () => {
    const summary = summarize(
      dau,
      days('2026-10-01', [...Array(7).fill(100), ...Array(7).fill(80)]),
    );
    expect(summary).toMatchObject({ recent: 80, prior: 100, trend: 'worse', tentative: false });
  });

  it('formats retention given as a fraction or a percentage the same way', () => {
    expect(formatValue('share', 0.231)).toBe('23.1%');
    expect(formatValue('share', 23.1)).toBe('23.1%');
    expect(formatValue('robux', 5234.4)).toBe('R$5,234');
  });
});
