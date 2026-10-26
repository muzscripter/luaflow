import type { MetricQuery, MetricSeries } from './roblox-port.js';

/**
 * Invented analytics for the mock adapter, so the health page can be tried without a Roblox
 * account. It deliberately contains a crash spike on the newest version and server memory that
 * grows with server age. Everything that shows it is labelled as demo data.
 */

export const DEMO_AGE_BUCKETS = ['0-1h', '1-3h', '3-6h', '6-12h', '12-24h', '24h+'];

function noise(seed: number, i: number): number {
  const x = Math.sin(seed * 9301 + i * 49297) * 233280;
  return x - Math.floor(x); // 0..1
}

function steps(query: MetricQuery): Date[] {
  const stepMs = query.granularity === 'OneHour' ? 3_600_000 : 86_400_000;
  const out: Date[] = [];
  const start = Math.ceil(query.startTime.getTime() / stepMs) * stepMs;
  for (let t = start; t < query.endTime.getTime() && out.length < 800; t += stepMs) {
    out.push(new Date(t));
  }
  return out;
}

export function demoMetric(universeId: string, query: MetricQuery): MetricSeries[] {
  const seed = Number(universeId.slice(-6)) || 7;
  const releaseAt = query.endTime.getTime() - 2 * 86_400_000;
  const series = (
    fn: (t: Date, i: number) => number | null,
    breakdowns: MetricSeries['breakdowns'] = [],
  ) => ({
    breakdowns,
    points: steps(query)
      .map((t, i) => ({ t, v: fn(t, i) }))
      .filter((p): p is { t: Date; v: number } => p.v !== null)
      .map((p) => ({ time: p.t.toISOString(), value: Math.round(p.v * 100) / 100 })),
  });
  const after = (t: Date) => t.getTime() >= releaseAt;

  switch (query.metric) {
    case 'ClientCrashRate15m':
      if (query.breakdown?.includes('PlaceVersion')) {
        return [
          series(
            (t, i) => (after(t) ? null : 0.8 + noise(seed, i) * 0.3),
            [{ dimension: 'PlaceVersion', value: '41' }],
          ),
          series(
            (t, i) => (after(t) ? 1.9 + noise(seed, i) * 0.4 : null),
            [{ dimension: 'PlaceVersion', value: '42' }],
          ),
        ];
      }
      return [series((t, i) => (after(t) ? 1.9 : 0.8) + noise(seed, i) * 0.3)];
    case 'MemoryUsageAvg':
      return DEMO_AGE_BUCKETS.map((bucket, b) => ({
        breakdowns: [{ dimension: 'ServerAgeBucket', value: bucket }],
        points: [
          {
            time: query.startTime.toISOString(),
            value: Math.round(1100 + b * 140 + noise(seed, b) * 40),
          },
        ],
      }));
    case 'OomUnexpectedExits':
      return [series((t, i) => Math.round((after(t) ? 14 : 4) + noise(seed, i) * 4))];
    case 'ServerCrashCount':
      return [series((_t, i) => (noise(seed, i + 50) > 0.85 ? 1 : 0))];
    case 'ServerFrameRateAvg':
      return [series((_t, i) => 57 + noise(seed, i + 9) * 2.5)];
    case 'PeakConcurrentPlayers':
      return [series((_t, i) => Math.round(220 + noise(seed, i + 3) * 80))];
    default:
      return [];
  }
}
