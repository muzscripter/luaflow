import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { demoMetric } from './analytics-demo.js';
import { parseBenchmark, parseMetricSeries, RobloxHttpAdapter } from './roblox-http.js';
import { RobloxApiError } from './roblox-port.js';
import { FakeRoblox } from './testing/fake-roblox.js';

const fake = new FakeRoblox();
beforeAll(() => fake.start());
afterAll(() => fake.stop());

describe('analytics query', () => {
  it('posts the documented request, polls the operation and keeps only valid points', async () => {
    fake.apiKeys.set('key-1', { scopes: [], enabled: true, expired: false });
    const waits: number[] = [];
    const adapter = new RobloxHttpAdapter({
      clientId: fake.clientId,
      clientSecret: fake.clientSecret,
      redirectUri: 'http://localhost/cb',
      baseUrl: fake.baseUrl,
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });
    const series = await adapter.queryMetric({ kind: 'api_key', apiKey: 'key-1' }, '42', {
      metric: 'ClientCrashRate15m',
      granularity: 'OneHour',
      startTime: new Date('2026-10-19T00:00:00Z'),
      endTime: new Date('2026-10-26T00:00:00Z'),
      breakdown: ['PlaceVersion'],
    });
    expect(fake.analyticsRequests.at(-1)).toEqual({
      metric: 'ClientCrashRate15m',
      granularity: 'OneHour',
      startTime: '2026-10-19T00:00:00.000Z',
      endTime: '2026-10-26T00:00:00.000Z',
      breakdown: ['PlaceVersion'],
    });
    expect(waits).toEqual([1000]);
    expect(series).toEqual([
      {
        breakdowns: [{ dimension: 'PlaceVersion', value: '7' }],
        points: [{ time: '2026-10-25T00:00:00Z', value: 1.5 }],
      },
    ]);
    await expect(
      adapter.queryMetric({ kind: 'api_key', apiKey: 'nope' }, '42', {
        metric: 'X',
        granularity: 'OneDay',
        startTime: new Date(),
        endTime: new Date(),
      }),
    ).rejects.toBeInstanceOf(RobloxApiError);
  });

  it('rejects responses without a values array', () => {
    expect(() => parseMetricSeries({ nope: 1 })).toThrow(RobloxApiError);
  });

  it('demo data has a crash spike on the newest version and memory that grows with age', () => {
    const end = new Date('2026-10-26T00:00:00Z');
    const start = new Date(end.getTime() - 7 * 86_400_000);
    const crash = demoMetric('123', {
      metric: 'ClientCrashRate15m',
      granularity: 'OneHour',
      startTime: start,
      endTime: end,
      breakdown: ['PlaceVersion'],
    });
    expect(crash.map((s) => s.breakdowns[0]?.value)).toEqual(['41', '42']);
    const memory = demoMetric('123', {
      metric: 'MemoryUsageAvg',
      granularity: 'None',
      startTime: start,
      endTime: end,
      breakdown: ['ServerAgeBucket'],
    });
    const values = memory.map((s) => s.points[0]?.value ?? 0);
    expect(values.at(-1)).toBeGreaterThan(values[0] ?? 0);
  });
});

describe('point status and benchmarks', () => {
  it('keeps a known point status and drops an unknown one', () => {
    const [series] = parseMetricSeries({
      values: [
        {
          breakdowns: [],
          dataPoints: [
            { time: '2026-10-20T00:00:00Z', value: 0.2, status: 'Projected' },
            { time: '2026-10-21T00:00:00Z', value: 0.3, status: 'Made up' },
          ],
        },
      ],
    });
    expect(series?.points).toEqual([
      { time: '2026-10-20T00:00:00Z', value: 0.2, status: 'Projected' },
      { time: '2026-10-21T00:00:00Z', value: 0.3 },
    ]);
  });

  it('reads percentiles from an experimental benchmark answer', () => {
    expect(
      parseBenchmark({
        result: {
          objective: 'MAXIMIZE',
          values: [
            { breakdownValue: '50', dataPoints: [{ time: '2026-10-20T00:00:00Z', value: 0.21 }] },
            { breakdownValue: { value: '90' }, dataPoints: [{ time: 'x', value: 'nope' }] },
          ],
        },
      }),
    ).toEqual({
      objective: 'MAXIMIZE',
      series: [
        { percentile: '50', points: [{ time: '2026-10-20T00:00:00Z', value: 0.21 }] },
        { percentile: '90', points: [] },
      ],
    });
    expect(() => parseBenchmark({ result: {} })).toThrow(RobloxApiError);
  });
});

describe('parseOwner', () => {
  it('reads the Cloud v2 owner name and ignores anything else', async () => {
    const { parseOwner } = await import('./roblox-http.js');
    expect(parseOwner('users/123', 'user')).toEqual({ kind: 'user', id: '123' });
    expect(parseOwner('groups/456', 'group')).toEqual({ kind: 'group', id: '456' });
    expect(parseOwner('groups/abc', 'group')).toBeNull();
    expect(parseOwner(undefined, 'user')).toBeNull();
  });
});
