'use client';

import {
  DISTRIBUTION_METRICS,
  type DistributionQuery,
  type DistributionResultDto,
  type MetricUnit,
} from '@luaflow/contracts';
import { useId, useState } from 'react';
import { ChartCard, ChartSkeleton } from '@/components/analytics/chart-card';
import {
  ControlField,
  ControlsRow,
  DateRangeSelect,
} from '@/components/analytics/date-range-select';
import { AnalyticsEmpty } from '@/components/analytics/empty-reason';
import { KpiCard, KpiRow } from '@/components/analytics/kpi-card';
import { AnalyticsPageShell } from '@/components/analytics/page-shell';
import { PillGroup } from '@/components/analytics/pill-group';
import { Provenance } from '@/components/analytics/provenance';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { ChartTable, TimeChart } from '@/components/analytics/time-chart';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { Select } from '@/components/ui/field';
import { formatNumber } from '@/lib/format';
import {
  SINGLE_COLOR,
  bucketRangeLabel,
  defaultRange,
  formatMetricValue,
  resolveRange,
  useDistribution,
  type ChartData,
  type DateRangeState,
} from '@/lib/analytics';

type DistributionMetric = (typeof DISTRIBUTION_METRICS)[number];

const METRIC: Record<DistributionMetric, { label: string; unit: MetricUnit; definition: string }> =
  {
    playtime_seconds: {
      label: 'Playtime',
      unit: 'seconds',
      definition: 'Time between session start and end events, summed per player.',
    },
    sessions: { label: 'Sessions', unit: 'count', definition: 'Session start events per player.' },
    robux_spent: {
      label: 'Robux spent',
      unit: 'robux',
      definition: 'Sum of purchase event values in Robux per player.',
    },
    purchases: { label: 'Purchases', unit: 'count', definition: 'Purchase events per player.' },
    level: {
      label: 'Level reached',
      unit: 'count',
      definition: 'Highest progression level per player, from progression events.',
    },
  };

const SCOPES = [
  { value: 'lifetime', label: 'Lifetime per player' },
  { value: 'per_day', label: 'Per player-day' },
] as const;

const BUCKETS = [6, 12, 20, 40];

/** How a value spreads across players: a histogram and its percentiles. */
export function DistributionsPage({ projectId }: { orgSlug: string; projectId: string }) {
  const { org, csrfToken } = useOrg();
  const id = useId();
  const [metric, setMetric] = useState<DistributionMetric>('playtime_seconds');
  const [scope, setScope] = useState<DistributionQuery['scope']>('lifetime');
  const [buckets, setBuckets] = useState(12);
  const [range, setRange] = useState<DateRangeState>(() => defaultRange('30d'));
  const query: DistributionQuery = { metric, scope, buckets, ...resolveRange(range) };
  const result = useDistribution(org.id, projectId, csrfToken, query);
  return (
    <AnalyticsPageShell
      projectId={projectId}
      title="Distributions"
      info="The share of players in each bucket of a value, from shipLua SDK events. Lifetime adds up each player’s whole history in the range; per player-day counts one value for every day a player played."
    >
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
        <DateRangeSelect value={range} onChange={setRange} />
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-fg-2">Scope</span>
          <PillGroup label="Scope" options={SCOPES} value={scope} onChange={setScope} />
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
      <QueryState
        query={result}
        loading={<ChartSkeleton height={240} />}
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(data) =>
          data.population === 0 ? (
            <AnalyticsEmpty reason="no_events" projectId={projectId} />
          ) : (
            <DistributionView data={data} />
          )
        }
      </QueryState>
    </AnalyticsPageShell>
  );
}

function DistributionView({ data }: { data: DistributionResultDto }) {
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
      <KpiRow className="lg:grid-cols-6">
        <KpiCard label="Median (p50)" value={fmt(pct.p50)} source="sdk" />
        <KpiCard label="Mean" value={fmt(data.mean)} />
        <KpiCard label="p25" value={fmt(pct.p25)} />
        <KpiCard label="p75" value={fmt(pct.p75)} />
        <KpiCard label="p90" value={fmt(pct.p90)} />
        <KpiCard label="p99" value={fmt(pct.p99)} />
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
          label={`${meta.label} distribution`}
        />
      </ChartCard>
    </div>
  );
}
