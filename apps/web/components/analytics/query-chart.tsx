'use client';

import type { QueryResultDto } from '@luaflow/contracts';
import type { ReactNode } from 'react';
import { DeltaBadge } from '@/components/dash/delta-badge';
import { computeDelta } from '@/components/dash/delta';
import { ChartCard, ChartSkeleton } from '@/components/analytics/chart-card';
import { AnalyticsEmpty } from '@/components/analytics/empty-reason';
import { Provenance } from '@/components/analytics/provenance';
import { ChartTable, TimeChart, type ChartKind } from '@/components/analytics/time-chart';
import { useOrg } from '@/components/app/org-context';
import { ChartMeaningTip } from '@/components/learn/metric-meaning';
import { QueryState } from '@/components/app/query-state';
import {
  formatMetricValue,
  hasAnyValue,
  isAdditive,
  seriesTotal,
  shapeSeries,
  useAnalyticsQuery,
  type AnalyticsQueryInput,
} from '@/lib/analytics';

export const NOT_AVAILABLE =
  'This analytics view isn’t available for this experience yet. Try again in a moment.';

/** The headline total of a result: the single series' total, or the sum of a split. */
export function resultTotal(result: QueryResultDto): number | null {
  const totals = result.series.map(seriesTotal).filter((v): v is number => v !== null);
  if (totals.length === 0) return null;
  const additive = isAdditive(result.metric);
  return additive ? totals.reduce((a, b) => a + b, 0) : (totals[0] ?? null);
}

export const BETTER = { higher: 'higher', lower: 'lower', neutral: 'neither' } as const;

/** The total's change against the previous period, when the query asked for it. */
export function resultChange(result: QueryResultDto): number | null {
  if (!result.compare) return null;
  return computeDelta(resultTotal(result), resultTotal({ ...result, series: result.compare }));
}

/** One Explore query rendered as a chart card, with its loading, error and empty states. */
export function QueryChart({
  projectId,
  query,
  title,
  kind = 'line',
  height = 200,
  totalLabel,
  actions,
  className,
  refetchInterval,
}: {
  projectId: string;
  query: AnalyticsQueryInput;
  title?: string;
  kind?: ChartKind;
  height?: number;
  totalLabel?: string;
  actions?: ReactNode;
  className?: string;
  refetchInterval?: number;
}) {
  const { org, csrfToken } = useOrg();
  const result = useAnalyticsQuery(
    org.id,
    projectId,
    csrfToken,
    query,
    refetchInterval ? { refetchInterval } : {},
  );
  return (
    <QueryState
      query={result}
      loading={<ChartSkeleton height={height} className={className} />}
      notFound={NOT_AVAILABLE}
      permission="read analytics"
    >
      {(data) => (
        <QueryResultChart
          data={data}
          projectId={projectId}
          title={title ?? data.metric.label}
          kind={kind}
          height={height}
          granularity={query.granularity ?? 'day'}
          totalLabel={totalLabel}
          actions={actions}
          className={className}
        />
      )}
    </QueryState>
  );
}

export function QueryResultChart({
  data,
  projectId,
  title,
  kind,
  height,
  granularity = 'day',
  totalLabel,
  actions,
  className,
}: {
  data: QueryResultDto;
  granularity?: 'hour' | 'day';
  projectId: string;
  title: string;
  kind: ChartKind;
  height: number;
  totalLabel?: string | undefined;
  actions?: ReactNode;
  className?: string | undefined;
}) {
  if (!hasAnyValue(data)) {
    return (
      <AnalyticsEmpty
        reason={data.meta.emptyReason}
        projectId={projectId}
        className={className}
        height={height}
      />
    );
  }
  const chart = shapeSeries(data.series, granularity, data.compare);
  const total = resultTotal(data);
  const delta = resultChange(data);
  return (
    <ChartCard
      title={
        <span className="inline-flex items-center gap-1.5">
          {title}
          <ChartMeaningTip metricId={data.metric.id} />
        </span>
      }
      totalLabel={totalLabel ?? data.metric.label}
      total={formatMetricValue(data.metric.unit, total)}
      actions={
        <>
          {data.compare ? (
            <DeltaBadge
              value={delta}
              better={BETTER[data.metric.better]}
              period="the previous period"
              needsData
            />
          ) : null}
          {actions}
        </>
      }
      className={className}
      table={<ChartTable data={chart} unit={data.metric.unit} />}
      footer={
        <Provenance
          source={data.meta.source}
          definition={data.metric.definition}
          freshAt={data.meta.freshAt}
          isDemo={data.meta.isDemo}
          tentative={data.meta.tentative}
          notes={data.meta.notes}
        />
      }
    >
      <TimeChart data={chart} unit={data.metric.unit} kind={kind} height={height} label={title} />
    </ChartCard>
  );
}
