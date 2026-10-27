import type { BenchmarkQuery, BenchmarkResult, MetricQuery, MetricSeries } from './roblox-port.js';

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

const DEMO_SOURCES: [string, number][] = [
  ['Continue play', 52_000],
  ['Home recommendations', 18_400],
  ['Sponsored ads', 6_900],
  ['Search', 4_100],
  ['Friends', 3_300],
  ['Search ads', 1_200],
  ['Other', 900],
];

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
    case 'UniqueUsersWithPlaySessions':
      if (query.breakdown?.includes('AcquisitionSource')) {
        // Demo mix only; Roblox's real source names come back as-is from the API.
        return DEMO_SOURCES.map(([source, base], i) => ({
          breakdowns: [{ dimension: 'AcquisitionSource', value: source }],
          points: [
            {
              time: query.startTime.toISOString(),
              value: Math.round(base * (0.85 + noise(seed, i) * 0.3)),
            },
          ],
        }));
      }
      return [series((_t, i) => 4200 + noise(seed, i) * 600)];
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
    case 'DailyActiveUsers':
      return [series((t, i) => Math.round((after(t) ? 2050 : 2400) + noise(seed, i + 11) * 260))];
    case 'ForwardD1Retention':
      // Day-1 retention is only known a day later, so the newest day has no value yet.
      return [
        series((t, i) =>
          t.getTime() > query.endTime.getTime() - 86_400_000
            ? null
            : (after(t) ? 0.19 : 0.23) + noise(seed, i + 21) * 0.02,
        ),
      ];
    case 'ForwardD7Retention':
      return [
        series((t, i) =>
          t.getTime() > query.endTime.getTime() - 7 * 86_400_000
            ? null
            : 0.065 + noise(seed, i + 31) * 0.01,
        ),
      ];
    case 'AverageSessionLengthMinutes':
      return [series((_t, i) => 11.5 + noise(seed, i + 41) * 2)];
    case 'DailyRevenue':
      return [series((_t, i) => Math.round(5200 + noise(seed, i + 51) * 1400))];
    case 'PayingUsersCVR':
      return [series((_t, i) => 0.011 + noise(seed, i + 61) * 0.003)];
    case 'AveragePlayTimeMinutesPerDAU':
      return [series((_t, i) => 24 + noise(seed, i + 71) * 5)];
    case 'ForwardD30Retention':
      return [
        series((t, i) =>
          t.getTime() > query.endTime.getTime() - 30 * 86_400_000
            ? null
            : 0.021 + noise(seed, i + 81) * 0.004,
        ),
      ];
    default:
      return [];
  }
}

/** Invented percentiles for the demo, so the benchmark view can be tried. Labelled as demo data. */
export function demoBenchmark(universeId: string, query: BenchmarkQuery): BenchmarkResult {
  const seed = Number(universeId.slice(-6)) || 7;
  const base: Record<string, [number, number, 'MAXIMIZE' | 'MINIMIZE']> = {
    ForwardD1Retention: [0.21, 0.32, 'MAXIMIZE'],
    ForwardD7Retention: [0.06, 0.11, 'MAXIMIZE'],
    AverageSessionLengthMinutes: [12, 24, 'MAXIMIZE'],
    PayingUsersCVR: [0.012, 0.03, 'MAXIMIZE'],
    ClientCrashRate15m: [1.1, 0.5, 'MINIMIZE'],
  };
  const entry = base[query.metric];
  if (!entry) return { objective: null, series: [] };
  const [median, strong, objective] = entry;
  const point = (value: number, i: number) => ({
    time: query.endTime.toISOString(),
    value: Math.round(value * (1 + (noise(seed, i) - 0.5) * 0.04) * 1000) / 1000,
  });
  return {
    objective,
    series: [
      { percentile: '50', points: [point(median, 1)] },
      { percentile: objective === 'MAXIMIZE' ? '90' : '10', points: [point(strong, 2)] },
    ],
  };
}
