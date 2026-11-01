'use client';

import type { InsightMetricDto, InsightMetricId, InsightsOverviewDto } from '@luaflow/contracts';
import { inKpiOrder } from '@/lib/kpi-order';
import { RefreshCw } from 'lucide-react';
import { Suspense, useMemo, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import {
  ChartFrame,
  DashCard,
  CompareToggle,
  DashboardFiltersProvider,
  DataTable,
  dataTableColumns,
  formatShortDate,
  FilterBar,
  Kpi,
  KpiRow,
  PercentileBar,
  Skeleton,
  TrendChart,
  trendTable,
  useDashboardFilters,
  type TrendSeries,
} from '@/components/dash';
import { metricFamily } from '@/components/dash/metric-meta';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { friendlyError } from '@/lib/api-errors';
import { FixItActions } from '@/components/states/fix-it';
import { timeAgo } from '@/lib/format';
import {
  canCompare,
  chartPoints,
  hoursPlayed,
  joinByDate,
  lastDays,
  latestDay,
  priorDays,
  rangeDays,
  summarize,
  summarizes,
  type Range,
} from '@/lib/game-metrics';
import { chartValue, formatMetric, useInsights, useRefreshInsights } from '@/lib/insights';
import { useReleases } from '@/lib/work';
import { useEvents } from '@/lib/liveops';
import { useExperiments } from '@/lib/experimentation';
import { chartMarkers } from '@/lib/chart-markers';
import { PinToHome } from '@/components/home/pin-toggle';
import { useMemberLayout, useUpdateLayout } from '@/lib/member-layout';
import { useExperience } from './experience-context';
import { MetricMeaningTip } from '@/components/learn/metric-meaning';
import { AccessDetail } from '@/components/insights/access';
import { ConnectAnalyticsButton, useAnalyticsRow } from './section';

/*
 * The game pages' shared reading of Roblox analytics: one query, the KPI strip, the trend chart,
 * and the honest states around them. Everything drawn is a day Roblox reported.
 */

export function useGameInsights() {
  const { org } = useOrg();
  const { project } = useExperience();
  const insights = useInsights(org.id, project.id);
  const data = insights.data;
  const metric = (id: InsightMetricId) => data?.metrics.find((m) => m.metric === id);
  const ready = data?.availability.state === 'ready';
  const hasData = Boolean(data?.metrics.some((m) => m.points.length > 0));
  return { insights, data, metric, ready, hasData };
}

/**
 * Markers for every trend chart of this game: updates shipped, LiveOps events starting and A/B
 * tests starting, each named so a dashed line on a chart says what happened that day.
 */
export function useReleaseMarkers(): { x: string; label: string }[] {
  const { org } = useOrg();
  const { project } = useExperience();
  const releases = useReleases(org.id).data ?? [];
  const events = useEvents(org.id).data ?? [];
  const tests = useExperiments(org.id, project.id, 'ALL').data ?? [];
  return chartMarkers({ projectId: project.id, releases, events, tests });
}

/**
 * The range, whether KPI changes can honestly compare with the previous period (always, when a
 * full prior window is stored), and whether the chart overlay of that period is on.
 */
export function useMetricWindow(): { range: Range; compare: boolean; overlay: boolean } {
  const { range, compare } = useDashboardFilters();
  const comparable = canCompare(range);
  return { range, compare: comparable, overlay: compare && comparable };
}

export function metricFormat(metric: Pick<InsightMetricDto, 'unit'>) {
  // Chart values for shares are already percentages.
  return (value: number) =>
    metric.unit === 'share' ? `${value.toFixed(1)}%` : formatMetric(metric.unit, value);
}

/**
 * Read state and the "Read again" control, for a page header. Says plainly when the numbers are
 * the demo adapter's.
 */
export function InsightsStatus({ data }: { data: InsightsOverviewDto | undefined }) {
  const { org, csrfToken, can } = useOrg();
  const { project } = useExperience();
  const toast = useToast();
  const refresh = useRefreshInsights(org.id, csrfToken);
  if (!data) return null;
  const lastRead = data.metrics
    .map((m) => m.fetch?.fetchedAt)
    .filter((v): v is string => Boolean(v))
    .sort()
    .at(-1);
  return (
    <span className="flex flex-wrap items-center gap-2 text-2xs text-fg-3">
      {data.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
      {lastRead ? (
        <span className="whitespace-nowrap">Read from Roblox {timeAgo(lastRead)}</span>
      ) : null}
      {data.availability.state === 'ready' && can('health.refresh') ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={refresh.isPending || data.refreshing}
          onClick={() =>
            refresh.mutate(project.id, {
              onError: (error) =>
                toast({
                  title: 'Roblox was not read',
                  description: error instanceof ApiError ? error.body.message : 'Try again.',
                }),
            })
          }
        >
          <RefreshCw aria-hidden className={cn(data.refreshing && 'animate-spin')} />
          {data.refreshing ? 'Reading' : 'Read again'}
        </Button>
      ) : null}
    </span>
  );
}

/**
 * When the numbers cannot be drawn yet: not connected, still being read, or nothing back from
 * Roblox. One compact line with the next step, in place of the chart area.
 */
export function AnalyticsGate({ children }: { children: ReactNode }) {
  const { insights, data, ready, hasData } = useGameInsights();
  const { row } = useAnalyticsRow();
  if (insights.isPending) {
    // The page's own shape while Roblox's numbers load: a row of tiles, then a chart.
    return (
      <div role="status" aria-label="Loading Roblox analytics" className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-[260px] w-full rounded-lg" />
      </div>
    );
  }
  if (insights.isError) {
    return (
      <ChartFrame
        title="Roblox analytics"
        state="error"
        stateTitle="The numbers could not be loaded"
        stateDetail={friendlyError(insights.error, 'Try again in a moment.').description}
        stateAction={
          <FixItActions
            error={friendlyError(insights.error)}
            onRetry={() => void insights.refetch()}
          />
        }
      >
        {null}
      </ChartFrame>
    );
  }
  if (!ready) {
    return (
      <ChartFrame
        title="Roblox analytics"
        state="unavailable"
        stateTitle="Roblox analytics aren’t connected for this game"
        stateDetail={
          row && row.state !== 'connected' ? (
            <div className="text-left">
              <AccessDetail row={row} showReconnect={false} />
            </div>
          ) : (
            (row?.detail ?? data?.availability.detail)
          )
        }
        stateAction={<ConnectAnalyticsButton row={row} />}
        height={160}
      >
        {null}
      </ChartFrame>
    );
  }
  if (!hasData) {
    return (
      <ChartFrame
        title="Roblox analytics"
        state="empty"
        stateTitle={
          data?.refreshing
            ? 'Reading this game’s analytics from Roblox'
            : 'Nothing read from Roblox yet'
        }
        stateDetail={
          data?.refreshing
            ? 'This takes about a minute.'
            : 'Read it now with “Read again”. shipLua keeps it fresh every day after that.'
        }
        height={160}
      >
        {null}
      </ChartFrame>
    );
  }
  return <>{children}</>;
}

/** A KPI tile per metric, over the page's range, optionally against the window before. */
export function MetricKpis({
  metrics,
  selected,
  onSelect,
  extra,
  minTileWidth = '9.5rem',
  maxColumns,
  /** When true, attach Creator Hub–style percentile bars only for metrics that have benchmarks. */
  withPercentiles = false,
}: {
  metrics: InsightMetricId[];
  selected?: InsightMetricId;
  onSelect?: (metric: InsightMetricId) => void;
  /** Tiles that are not a stored metric, e.g. a derived number; drawn after the rest. */
  extra?: ReactNode;
  minTileWidth?: string;
  maxColumns?: number;
  withPercentiles?: boolean;
}) {
  const { metric, data } = useGameInsights();
  const { range, compare } = useMetricWindow();
  const benchmarks = data?.benchmarks ?? [];
  return (
    <KpiRow label="Key numbers" minTileWidth={minTileWidth} maxColumns={maxColumns}>
      {inKpiOrder(metrics).map((id) => {
        const m = metric(id);
        if (!m) return null;
        const summary = summarize(m.points, range, summarizes(id));
        const spark = lastDays(m.points, rangeDays(range));
        const tentativeFrom = spark.findIndex((p) => p.status !== null && p.status !== 'Valid');
        const how = summarizes(id);
        const label = how === 'sum' ? `${m.label}, total` : m.label;
        const bench = withPercentiles ? benchmarks.find((b) => b.metric === id) : undefined;
        const median = bench?.percentiles.find((p) => p.percentile === '50')?.value;
        const strong = bench?.percentiles.find((p) => p.percentile !== '50');
        const tile = {
          label: <MetricMeaningTip metricId={id} label={label} />,
          family: metricFamily(id),
          value: formatMetric(m.unit, summary.value),
          tentative: summary.tentative,
          ...(how === 'max' ? { hint: 'Highest day in range' as const } : {}),
          spark: spark.map((p) => chartValue(m.unit, p.value)),
          ...(tentativeFrom >= 0 ? { sparkTentativeFrom: tentativeFrom } : {}),
          ...(compare
            ? {
                delta: {
                  value: summary.change,
                  better: m.better,
                  period: `previous ${rangeDays(range)} days`,
                },
              }
            : {}),
          state: summary.value === null ? ('empty' as const) : ('ready' as const),
          stateText: 'No data',
          ...(onSelect ? { onClick: () => onSelect(id), selected: selected === id } : {}),
        };
        if (bench && median !== undefined) {
          return (
            <Kpi
              key={id}
              {...tile}
              own={summary.value}
              percentile={{
                median,
                strong: strong?.value,
                better: m.better === 'lower' ? 'lower' : 'higher',
                format: (v) => formatMetric(m.unit, v),
              }}
            />
          );
        }
        return <Kpi key={id} {...tile} />;
      })}
      {extra}
    </KpiRow>
  );
}

/**
 * Total hours played over the range: Roblox's playtime per daily player times its daily players,
 * on days where it reported both. Derived, and the tile says so.
 */
export function HoursPlayedKpi() {
  const { metric } = useGameInsights();
  const { range, compare } = useMetricWindow();
  const playtime = metric('AveragePlayTimeMinutesPerDAU');
  const dau = metric('DailyActiveUsers');
  if (!playtime || !dau) return null;
  const daily = hoursPlayed(playtime.points, dau.points);
  const summary = summarize(daily, range, 'sum');
  const spark = lastDays(daily, rangeDays(range));
  return (
    <Kpi
      label="Hours played, total"
      family={metricFamily('AveragePlayTimeMinutesPerDAU')}
      value={formatMetric('count', summary.value === null ? null : Math.round(summary.value))}
      hint="Playtime × daily players"
      tentative={summary.tentative}
      spark={spark.map((p) => p.value)}
      {...(compare
        ? {
            delta: {
              value: summary.change,
              better: 'higher',
              period: `previous ${rangeDays(range)} days`,
            },
          }
        : {})}
      state={summary.value === null ? 'empty' : 'ready'}
      stateText="Needs playtime and daily players"
    />
  );
}

/**
 * This game against similar experiences, from Roblox's benchmarks API, which Roblox calls
 * experimental. Each row places the game's number on a track between the median and the strong
 * end Roblox gives (90th percentile, or 10th where lower is better).
 */
export function BenchmarksCard() {
  const { data, metric } = useGameInsights();
  const { range } = useMetricWindow();
  const rows = (data?.benchmarks ?? []).flatMap((b) => {
    const m = metric(b.metric);
    const median = b.percentiles.find((p) => p.percentile === '50')?.value;
    const strong = b.percentiles.find((p) => p.percentile !== '50');
    if (!m || median === undefined) return [];
    const own = summarize(m.points, range, summarizes(b.metric)).value;
    return [{ b, m, median, strong, own }];
  });
  return (
    <DashCard
      title="Compared with similar experiences"
      description="Roblox benchmarks, an experimental API"
    >
      {rows.length === 0 ? (
        <p className="text-xs text-fg-3">
          Roblox returned no benchmarks for this game yet. They need enough players to compare.
        </p>
      ) : (
        <ul className="space-y-3.5">
          {rows.map(({ b, m, median, strong, own }) => (
            <li key={b.metric}>
              <PercentileBar
                label={b.label}
                own={own}
                median={median}
                strong={strong?.value}
                better={m.better === 'lower' ? 'lower' : 'higher'}
                format={(v) => formatMetric(m.unit, v)}
              />
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}

/** One or more metrics over the page's range, with releases marked and a table view. */
export function MetricTrend({
  metrics,
  title,
  subtitle,
  toolbar,
  kind = 'line',
  height = 260,
}: {
  metrics: InsightMetricId[];
  title?: ReactNode;
  subtitle?: ReactNode;
  toolbar?: ReactNode;
  kind?: 'line' | 'area';
  height?: number;
}) {
  const { metric } = useGameInsights();
  const { project } = useExperience();
  const { range, compare: comparable, overlay } = useMetricWindow();
  const markers = useReleaseMarkers();
  const shown = metrics.map(metric).filter((m): m is InsightMetricDto => Boolean(m));
  const first = shown[0];
  if (!first) return null;
  const end = latestDay(shown);
  const series: TrendSeries[] = shown.map((m) => ({
    id: m.metric,
    label: m.label,
    points: chartPoints(m, range, end),
  }));
  const single = shown.length === 1;
  const prior =
    overlay && single
      ? {
          id: 'prior',
          label: `Prior ${rangeDays(range)} days`,
          points: priorDays(first.points, rangeDays(range), end).map((p) => ({
            date: p.date,
            value: chartValue(first.unit, p.value),
          })),
        }
      : undefined;
  const dates = new Set(series.flatMap((s) => s.points.map((p) => p.date)));
  const format = metricFormat(first);
  const empty = series.every((s) => s.points.length === 0);
  return (
    <ChartFrame
      title={title ?? first.label}
      subtitle={subtitle ?? (single ? first.description : undefined)}
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          {toolbar}
          {comparable && single ? <CompareToggle /> : null}
          {single ? (
            <PinToHome
              pin={{ kind: 'metric', projectId: project.id, metric: first.metric }}
              label={first.label}
            />
          ) : null}
        </div>
      }
      legend={[
        ...series.map((s) => ({ label: s.label })),
        ...(prior ? [{ label: prior.label, dashed: true }] : []),
      ]}
      table={trendTable(series, {
        format,
        caption: `${typeof title === 'string' ? title : first.label} by day`,
      })}
      height={height}
      state={empty ? 'empty' : 'ready'}
      stateTitle="No days reported in this range"
    >
      <TrendChart
        series={series}
        {...(prior ? { compare: prior } : {})}
        kind={kind}
        markers={markers.filter((m) => dates.has(m.x))}
        format={format}
        {...(first.unit === 'share' || first.unit === 'percent'
          ? { axisFormat: (v: number) => `${Math.round(v)}%` }
          : {})}
        label={typeof title === 'string' ? title : first.label}
      />
    </ChartFrame>
  );
}

/** The date range row for a game page, inside the page's filter provider. */
export function GameFilterBar({ right }: { right?: ReactNode }) {
  return <FilterBar right={right} />;
}

/** Filters in the URL for a game page; Suspense because they read the search params. */
export function GameFilters({ children }: { children: ReactNode }) {
  const { org, csrfToken } = useOrg();
  const layout = useMemberLayout(org.id);
  const save = useUpdateLayout(org.id, csrfToken);
  // One range for every game page, remembered per person: set it once and every page follows.
  const remembered = layout.data?.range ?? '28d';
  return (
    <Suspense>
      <DashboardFiltersProvider
        defaultRange={remembered}
        onRangeChange={(range) => {
          if (range !== remembered) save.mutate({ range });
        }}
      >
        {children}
      </DashboardFiltersProvider>
    </Suspense>
  );
}

interface DayRow {
  date: string;
  values: Record<string, number | null>;
}

const NO_ROWS: DayRow[] = [];

/** The page's metrics day by day, newest first: the exact numbers behind the charts. */
export function DailyMetricsTable({
  id,
  metrics,
  label = 'Day by day',
}: {
  id: string;
  metrics: InsightMetricId[];
  label?: string;
}) {
  const { metric, insights } = useGameInsights();
  const { range } = useMetricWindow();
  const shown = metrics.map(metric).filter((m): m is InsightMetricDto => Boolean(m));
  const key = shown.map((m) => m.metric).join(',');
  const columns = useMemo(() => {
    const col = dataTableColumns<DayRow>();
    return col.columns([
      col.accessor('date', {
        header: 'Day',
        cell: (info) => (
          <span className="whitespace-nowrap">{formatShortDate(info.getValue())}</span>
        ),
      }),
      ...shown.map((m) =>
        col.accessor((row) => row.values[m.metric] ?? null, {
          id: m.metric,
          header: m.label,
          meta: { numeric: true, empty: '—' },
          cell: (info) => {
            const value = info.getValue();
            return value === null ? '—' : formatMetric(m.unit, value);
          },
        }),
      ),
    ]);
    // The metric list is the only input; shown is rebuilt from it each render.
  }, [key]);
  const rows = useMemo(
    () =>
      shown.length === 0
        ? NO_ROWS
        : joinByDate(
            shown.map((m) => ({
              key: m.metric,
              points: lastDays(m.points, rangeDays(range), latestDay(shown)),
            })),
          ),
    [key, range, insights.dataUpdatedAt],
  );
  return (
    <DataTable
      id={id}
      label={label}
      columns={columns}
      data={rows}
      getRowId={(row) => row.date}
      defaultSorting={[{ id: 'date', desc: true }]}
      defaultPageSize={10}
      state={insights.isPending ? 'loading' : rows.length === 0 ? 'empty' : 'ready'}
      stateTitle="No days reported in this range"
    />
  );
}
