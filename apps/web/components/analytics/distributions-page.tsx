'use client';

import {
  DISTRIBUTION_METRICS,
  type DistributionQuery,
  type DistributionResultDto,
  type MetricUnit,
} from '@luaflow/contracts';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { ChartCard, ChartSkeleton } from '@/components/analytics/chart-card';
import {
  ControlField,
  ControlsRow,
  DateRangeSelect,
} from '@/components/analytics/date-range-select';
import { AnalyticsEmpty } from '@/components/analytics/empty-reason';
import { Kpi, KpiRow } from '@/components/dash/kpi';
import { PillGroup } from '@/components/analytics/pill-group';
import { Provenance, SourceBadge } from '@/components/analytics/provenance';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { ChartTable, TimeChart } from '@/components/analytics/time-chart';
import { computeDelta, type Better } from '@/components/dash';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { Select } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import {
  SINGLE_COLOR,
  bucketRangeLabel,
  defaultRange,
  formatMetricValue,
  previousPeriod,
  resolveRange,
  useDistribution,
  type ChartData,
  type DateRangeState,
} from '@/lib/analytics';

type DistributionMetric = (typeof DISTRIBUTION_METRICS)[number];

const METRIC: Record<
  DistributionMetric,
  { label: string; unit: MetricUnit; definition: string; better: Better }
> = {
  playtime_seconds: {
    label: 'Playtime',
    unit: 'seconds',
    better: 'higher',
    definition: 'Time between session start and end events, summed per player.',
  },
  sessions: {
    label: 'Sessions',
    unit: 'count',
    better: 'higher',
    definition: 'Session start events per player.',
  },
  robux_spent: {
    label: 'Robux spent',
    unit: 'robux',
    better: 'higher',
    definition: 'Sum of purchase event values in Robux per player.',
  },
  purchases: {
    label: 'Purchases',
    unit: 'count',
    better: 'higher',
    definition: 'Purchase events per player.',
  },
  level: {
    label: 'Level reached',
    unit: 'count',
    better: 'higher',
    definition: 'Highest progression level per player, from progression events.',
  },
};

const SCOPES = [
  { value: 'lifetime', label: 'All time' },
  { value: 'per_day', label: 'Per day' },
] as const;

const BUCKETS = [6, 12, 20, 40];
const DEFAULT_BUCKETS = 12;

/** Common spreads, built only from the metrics and scopes the query supports. */
const PRESETS: readonly {
  value: string;
  label: string;
  metric: DistributionMetric;
  scope: DistributionQuery['scope'];
}[] = [
  {
    value: 'playtime',
    label: 'Playtime per player',
    metric: 'playtime_seconds',
    scope: 'lifetime',
  },
  { value: 'daily', label: 'Playtime per day', metric: 'playtime_seconds', scope: 'per_day' },
  { value: 'sessions', label: 'Sessions per player', metric: 'sessions', scope: 'lifetime' },
  { value: 'spend', label: 'Robux spent per player', metric: 'robux_spent', scope: 'lifetime' },
  { value: 'purchases', label: 'Purchases per player', metric: 'purchases', scope: 'lifetime' },
  { value: 'level', label: 'Level reached', metric: 'level', scope: 'lifetime' },
];

export const DEFAULT_SPREAD_PRESET = 'playtime';
export const isSpreadPreset = (value: string | null): value is string =>
  PRESETS.some((p) => p.value === value);

/** What Player spread measures, for the Explore header. */
export const SPREAD_INFO =
  'The share of players in each bucket of a value, from shipLua SDK events. All time adds up each player’s whole history in the range; per day counts one value for every day a player played.';

/**
 * How a value spreads across players: presets, a histogram and its percentiles. It is the Player
 * spread chart type of Explore; the page keeps the chosen preset in the URL.
 */
export function DistributionsPanel({
  projectId,
  preset: initialPreset,
  onPreset,
}: {
  projectId: string;
  /** The preset the page opened with. */
  preset: string;
  onPreset: (value: string) => void;
}) {
  const { org, csrfToken } = useOrg();
  const id = useId();
  const start = PRESETS.find((p) => p.value === initialPreset) ?? PRESETS[0]!;
  const [metric, setMetric] = useState<DistributionMetric>(start.metric);
  const [scope, setScope] = useState<DistributionQuery['scope']>(start.scope);
  const [buckets, setBuckets] = useState(DEFAULT_BUCKETS);
  const [range, setRange] = useState<DateRangeState>(() => defaultRange('30d'));
  const [customize, setCustomize] = useState(false);
  const days = resolveRange(range);
  const query: DistributionQuery = { metric, scope, buckets, ...days };
  const result = useDistribution(org.id, projectId, csrfToken, query);
  const before = useDistribution(org.id, projectId, csrfToken, {
    ...query,
    ...previousPeriod(days),
  });
  const preset = PRESETS.find((p) => p.metric === metric && p.scope === scope)?.value ?? '';
  const applyPreset = (value: string) => {
    const next = PRESETS.find((p) => p.value === value);
    if (!next) return;
    setMetric(next.metric);
    setScope(next.scope);
    onPreset(value);
  };
  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-fg-2">Show</span>
        <PillGroup label="Presets" options={PRESETS} value={preset} onChange={applyPreset} />
      </div>
      <ControlsRow>
        <DateRangeSelect value={range} onChange={setRange} />
      </ControlsRow>
      <div>
        <button
          type="button"
          aria-expanded={customize}
          aria-controls={`${id}-customize`}
          onClick={() => setCustomize((open) => !open)}
          className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-fg-2 hover:bg-surface-2 hover:text-fg"
        >
          <ChevronDown
            aria-hidden
            className={cn('size-3.5 transition-transform', !customize && '-rotate-90')}
          />
          Customize
          {preset === '' ? <span className="text-fg-3">· custom</span> : null}
        </button>
        {customize ? (
          <div id={`${id}-customize`} className="mt-2">
            <ControlsRow>
              <ControlField label="Metric" htmlFor={`${id}-metric`} className="w-40">
                <Select
                  id={`${id}-metric`}
                  value={metric}
                  onChange={(event) => setMetric(event.target.value as DistributionMetric)}
                >
                  {DISTRIBUTION_METRICS.map((m) => (
                    <option key={m} value={m}>
                      {METRIC[m].label}
                    </option>
                  ))}
                </Select>
              </ControlField>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-fg-2">Count</span>
                <PillGroup label="Count" options={SCOPES} value={scope} onChange={setScope} />
              </div>
              <ControlField label="Buckets" htmlFor={`${id}-buckets`} className="w-24">
                <Select
                  id={`${id}-buckets`}
                  value={buckets}
                  onChange={(event) => setBuckets(Number(event.target.value))}
                >
                  {BUCKETS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </Select>
              </ControlField>
            </ControlsRow>
            <p className="mt-1.5 text-2xs text-fg-3">Presets keep your bucket count ({buckets}).</p>
          </div>
        ) : null}
      </div>
      <QueryState
        query={result}
        loading={<ChartSkeleton height={240} />}
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(data) =>
          data.population === 0 ? (
            <AnalyticsEmpty reason="no_events" projectId={projectId} variant="page" />
          ) : (
            <DistributionView data={data} previous={before.data ?? null} scope={scope} />
          )
        }
      </QueryState>
    </>
  );
}

function DistributionView({
  data,
  previous,
  scope,
}: {
  data: DistributionResultDto;
  previous: DistributionResultDto | null;
  /** Lifetime totals are not period-bound, so only per-day values get a change badge. */
  scope: DistributionQuery['scope'];
}) {
  const meta = METRIC[data.metric];
  const chart: ChartData = {
    labels: data.buckets.map((b) => bucketRangeLabel(b, data.metric)),
    tentative: data.buckets.map(() => false),
    series: [
      {
        key: 'share',
        label: 'Share of players',
        color: SINGLE_COLOR,
        values: data.buckets.map((b) => b.share),
        total: null,
      },
    ],
  };
  const pct = data.percentiles;
  const fmt = (v: number | null) => formatMetricValue(meta.unit, v);
  return (
    <div className="space-y-4">
      <KpiRow
        label="Player spread"
        minTileWidth="7rem"
        footer={
          <>
            Source <SourceBadge source="sdk" />
          </>
        }
      >
        <Kpi
          label="Median"
          value={fmt(pct.p50)}
          delta={{
            value: scope === 'per_day' ? computeDelta(pct.p50, previous?.percentiles.p50) : null,
            better: meta.better,
            period: 'previous period',
          }}
        />
        <Kpi label="Mean" value={fmt(data.mean)} />
        <Kpi label="p25" value={fmt(pct.p25)} />
        <Kpi label="p75" value={fmt(pct.p75)} />
        <Kpi label="p90" value={fmt(pct.p90)} />
        <Kpi label="p99" value={fmt(pct.p99)} />
      </KpiRow>
      <ChartCard
        title={`${meta.label} per player`}
        totalLabel="Players"
        total={formatNumber(data.population)}
        table={
          <div className="space-y-2">
            <ChartTable data={chart} unit="share" />
            <p className="text-2xs text-fg-3">
              Player counts:{' '}
              {data.buckets
                .map((b) => `${bucketRangeLabel(b, data.metric)} ${formatNumber(b.count)}`)
                .join(' · ')}
            </p>
          </div>
        }
        footer={
          <Provenance
            source="sdk"
            isDemo={data.meta.isDemo}
            definition={meta.definition}
            notes={data.meta.notes}
          />
        }
      >
        <TimeChart
          data={chart}
          unit="share"
          kind="bar"
          height={240}
          label={`${meta.label} spread`}
        />
      </ChartCard>
    </div>
  );
}
