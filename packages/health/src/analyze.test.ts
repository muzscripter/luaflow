import type { MetricSeries } from '@luaflow/connections';
import { describe, expect, it } from 'vitest';
import { ageHours, analyzeHealth, type HealthData } from './analyze.js';

const days = (values: number[]): MetricSeries[] => [
  {
    breakdowns: [],
    points: values.map((value, i) => ({
      time: new Date(Date.UTC(2026, 9, 10 + i)).toISOString(),
      value,
    })),
  },
];
const version = (v: string, values: number[]): MetricSeries => ({
  breakdowns: [{ dimension: 'PlaceVersion', value: v }],
  points: values.map((value, i) => ({
    time: `2026-10-20T${String(i).padStart(2, '0')}:00:00Z`,
    value,
  })),
});
const age = (label: string, value: number): MetricSeries => ({
  breakdowns: [{ dimension: 'ServerAgeBucket', value: label }],
  points: [{ time: '2026-10-20T00:00:00Z', value }],
});
const empty: HealthData = {
  crashByVersion: null,
  crashDaily: null,
  memoryByAge: null,
  oomDaily: null,
  serverCrashDaily: null,
  fpsDaily: null,
  playersDaily: null,
};
const checks = (data: Partial<HealthData>) =>
  analyzeHealth({ ...empty, ...data }).alerts.map((a) => a.check);

describe('analyzeHealth', () => {
  it('flags a crash rise on the newest place version, and not the general trend twice', () => {
    const data = {
      crashByVersion: [version('9', Array(8).fill(1)), version('10', Array(8).fill(2.2))],
      crashDaily: days([1, 1, 1, 1, 1, 1, 2.2, 2.2, 2.2]),
    };
    const result = analyzeHealth({ ...empty, ...data });
    expect(result.alerts.map((a) => [a.check, a.severity])).toEqual([
      ['crash-rate-new-version', 'high'],
    ]);
    expect(result.alerts[0]?.detail).toContain('2.2 on version 10, against 1 on version 9');
  });

  it('needs enough data before blaming a version', () => {
    expect(
      checks({ crashByVersion: [version('9', Array(8).fill(1)), version('10', [3, 3])] }),
    ).toEqual([]);
    expect(checks({ crashDaily: days([1, 1, 1, 1, 1, 1, 1.6, 1.7, 1.6]) })).toEqual([
      'crash-rate-rising',
    ]);
    expect(checks({ crashDaily: days([1, 1, 1, 1, 1, 1, 1.2, 1.1, 1.2]) })).toEqual([]);
  });

  it('spots memory that grows with server age and orders buckets by age', () => {
    const leak = [
      age('24h+', 1600),
      age('0-1h', 1000),
      age('3-6h', 1250),
      age('1-3h', 1100),
      age('12-24h', 1500),
    ];
    const result = analyzeHealth({ ...empty, memoryByAge: leak });
    expect(result.alerts.map((a) => a.check)).toEqual(['server-memory-grows']);
    expect(result.charts[0]?.points.map((p) => p.label)).toEqual([
      '0-1h',
      '1-3h',
      '3-6h',
      '12-24h',
      '24h+',
    ]);
    expect(
      checks({ memoryByAge: [age('0-1h', 1000), age('1-3h', 1020), age('3-6h', 990)] }),
    ).toEqual([]);
    const unknown = analyzeHealth({ ...empty, memoryByAge: [age('young', 1), age('old', 2)] });
    expect(unknown.gaps).toHaveLength(1);
  });

  it('reads age bucket labels', () => {
    expect(ageHours('0-1h')).toBe(0);
    expect(ageHours('30 minutes')).toBe(0.5);
    expect(ageHours('2 days')).toBe(48);
    expect(ageHours('24h+')).toBe(24.5);
    expect(ageHours('young')).toBeNull();
  });

  it('flags out-of-memory exits, server crashes and slow servers', () => {
    expect(checks({ oomDaily: days([2, 3, 2, 3, 2, 3, 9, 10, 12]) })).toEqual(['oom-exits-rising']);
    expect(checks({ oomDaily: days([0, 0, 0, 0, 0, 0, 1, 1, 1]) })).toEqual([]);
    expect(checks({ serverCrashDaily: days([0, 0, 1, 0, 2, 0, 1]) })).toEqual(['server-crashes']);
    expect(checks({ fpsDaily: days([60, 59, 40, 38, 41]) })).toEqual(['server-frame-rate-low']);
    expect(checks({ fpsDaily: days([60, 59, 58]) })).toEqual([]);
  });
});
