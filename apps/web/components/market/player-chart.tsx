'use client';

import type { MarketDailyPoint } from '@luaflow/contracts';
import { useMemo, useState } from 'react';
import { LazyTrendChart as TrendChart } from '@/components/dash/charts/lazy-trend-chart';
import { seriesColor } from '@/components/dash/charts/theme';
import type { TrendSeries } from '@/components/dash/charts/trend-data';
import { ToggleGroup } from '@/components/dash/toggle-group';
import { formatCompact } from '@/lib/format';
import { num } from './bits';

export const CHART_RANGES = ['24h', '7d', '30d', '90d', 'all'] as const;
export type ChartRange = (typeof CHART_RANGES)[number];
const RANGE_DAYS: Record<ChartRange, number | null> = {
  '24h': 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
  all: null,
};
const RANGE_LABEL: Record<ChartRange, string> = {
  '24h': '24H',
  '7d': '7D',
  '30d': '30D',
  '90d': '90D',
  all: 'All',
};

export interface PlayerSource {
  id: string;
  label: string;
  hourly?: readonly { at: string; avg: number; peak: number }[];
  daily: readonly MarketDailyPoint[];
}

const hourFmt = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  timeZone: 'UTC',
});
const dayFmt = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Points for one source in a range: hourly readings for 24h/7d when we have them, else days. */
function pointsFor(src: PlayerSource, range: ChartRange, now: number) {
  const days = RANGE_DAYS[range];
  const cutoff = days === null ? -Infinity : now - days * 86_400_000;
  const useHourly = (range === '24h' || range === '7d') && (src.hourly?.length ?? 0) > 1;
  if (useHourly) {
    return {
      hourly: true,
      points: (src.hourly ?? [])
        .filter((h) => Date.parse(h.at) >= cutoff)
        .map((h) => ({ date: h.at, value: h.avg, peak: h.peak, low: h.avg })),
    };
  }
  return {
    hourly: false,
    points: src.daily
      .filter((d) => Date.parse(`${d.day}T23:59:59Z`) >= cutoff)
      .map((d) => ({ date: d.day, value: d.avg, peak: d.peak, low: d.low })),
  };
}

/**
 * Player history with 24h to all-time ranges, sharing one range across every series so
 * comparisons line up. Shows high, low, average and peak for the visible range. Ranges with no
 * readings are disabled rather than drawn empty.
 */
export function PlayerChart({
  sources,
  height = 260,
  defaultRange = '30d',
  showStats = true,
}: {
  sources: readonly PlayerSource[];
  height?: number;
  defaultRange?: ChartRange;
  showStats?: boolean;
}) {
  const [range, setRange] = useState<ChartRange>(defaultRange);
  const now = Date.now();
  const span = useMemo(() => {
    const firsts = sources.flatMap((s) => [
      ...(s.daily[0] ? [Date.parse(`${s.daily[0].day}T00:00:00Z`)] : []),
      ...(s.hourly?.[0] ? [Date.parse(s.hourly[0].at)] : []),
    ]);
    return firsts.length ? (now - Math.min(...firsts)) / 86_400_000 : 0;
  }, [sources, now]);
  const built = useMemo(
    () => sources.map((s) => ({ src: s, ...pointsFor(s, range, now) })),
    [sources, range],
  );
  const hourly = built.some((b) => b.hourly);
  const series: TrendSeries[] = built.map((b) => ({
    id: b.src.id,
    label: b.src.label,
    points: b.points.map((p) => ({ date: p.date, value: p.value })),
  }));
  const all = built.flatMap((b) => b.points);
  const stats =
    all.length > 0
      ? {
          high: Math.max(...all.map((p) => p.value)),
          low: Math.min(...all.map((p) => p.low)),
          avg: all.reduce((s, p) => s + p.value, 0) / all.length,
          peak: Math.max(...all.map((p) => p.peak)),
        }
      : null;
  const options = CHART_RANGES.map((r) => ({
    value: r,
    label: RANGE_LABEL[r],
    // A range is available once we have readings reaching into it; "All" always is.
    disabled: r !== 'all' && r !== '24h' && r !== '7d' && span < (RANGE_DAYS[r] ?? 0) * 0.25,
  }));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {showStats && stats && sources.length === 1 ? (
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {(
              [
                ['High', stats.high],
                ['Low', stats.low],
                ['Average', stats.avg],
                ['Peak reading', stats.peak],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex items-baseline gap-1.5">
                <dt className="text-fg-3">{k}</dt>
                <dd className="font-mono text-fg tabular-nums">{num(v)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <span />
        )}
        <ToggleGroup label="Chart range" value={range} onChange={setRange} options={options} />
      </div>
      {sources.length > 1 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Legend">
          {sources.map((s, i) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <span
                className="h-0.5 w-4 rounded-full"
                style={{ background: seriesColor(i) }}
                aria-hidden
              />
              <span className="max-w-48 truncate text-fg-2">{s.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {all.length < 2 ? (
        <div
          className="flex items-center justify-center rounded-lg border border-dashed border-line text-xs text-fg-3"
          style={{ height }}
        >
          Not enough readings in this range yet. History builds up from the day shipLua started
          tracking this game.
        </div>
      ) : (
        <TrendChart
          series={series}
          kind={sources.length === 1 ? 'area' : 'line'}
          height={height}
          format={(v) => `${formatCompact(Math.round(v))} players`}
          dateFormat={(d) =>
            hourly && d.length > 10
              ? hourFmt.format(new Date(d))
              : dayFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`))
          }
          label="Players over time"
        />
      )}
      <p className="text-2xs text-fg-3">
        {hourly
          ? 'Hourly averages of our readings (UTC).'
          : 'Daily averages of our readings (UTC). Peaks are the highest single reading that day.'}{' '}
        Concurrent players are snapshots; gaps mean no reading, not zero.
      </p>
    </div>
  );
}
