'use client';

import type { DashboardWidget as Widget } from '@luaflow/contracts';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import Link from 'next/link';
import { ChartCard, ChartSkeleton } from '@/components/analytics/chart-card';
import { AnalyticsEmpty, AnalyticsEmptyLine } from '@/components/analytics/empty-reason';
import { Provenance } from '@/components/analytics/provenance';
import { DeltaBadge } from '@/components/dash/delta-badge';
import {
  BETTER,
  NOT_AVAILABLE,
  QueryChart,
  resultChange,
  resultTotal,
} from '@/components/analytics/query-chart';
import { ChartTable } from '@/components/analytics/time-chart';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import {
  exploreHref,
  formatMetricValue,
  hasAnyValue,
  shapeSeries,
  useAnalyticsQuery,
  type DayRange,
} from '@/lib/analytics';

export const WIDTHS = [
  { value: 3, label: 'Quarter' },
  { value: 4, label: 'Third' },
  { value: 6, label: 'Half' },
  { value: 8, label: 'Two thirds' },
  { value: 12, label: 'Full' },
];

/** Edit controls shown on a widget while the dashboard is being edited. */
export interface WidgetEditing {
  index: number;
  count: number;
  onMove: (by: number) => void;
  onResize: (w: number) => void;
  onRemove: () => void;
}

/** One dashboard widget: an Explore query drawn as a chart, a KPI or a table. */
export function DashboardWidgetView({
  widget,
  projectId,
  range,
  editing,
}: {
  widget: Widget;
  projectId: string;
  /** The dashboard's date range, which replaces the saved one. */
  range: DayRange;
  editing?: WidgetEditing | undefined;
}) {
  const { href } = useOrg();
  const query = { ...widget.query, ...range };
  const open = (
    <Link
      href={exploreHref(href(`/experiences/${projectId}`), {
        metric: widget.query.metric,
        ...range,
        ...(widget.query.event
          ? {
              category: widget.query.event.category,
              ...(widget.query.event.name ? { name: widget.query.event.name } : {}),
            }
          : {}),
      })}
      className="text-2xs text-fg-3 underline-offset-2 hover:text-fg hover:underline"
    >
      Explore
    </Link>
  );
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {editing ? <EditBar widget={widget} editing={editing} /> : null}
      {widget.chart === 'kpi' ? (
        <KpiWidget widget={widget} projectId={projectId} range={range} />
      ) : widget.chart === 'table' ? (
        <TableWidget widget={widget} projectId={projectId} range={range} />
      ) : (
        <QueryChart
          projectId={projectId}
          query={query}
          title={widget.title}
          kind={widget.chart}
          height={Math.max(widget.h, 2) * 70}
          actions={open}
        />
      )}
    </div>
  );
}

function EditBar({ widget, editing }: { widget: Widget; editing: WidgetEditing }) {
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-md bg-bg-subtle px-2 py-1 hairline">
      <span className="mr-auto truncate text-2xs text-fg-3">{widget.title}</span>
      <Select
        aria-label={`Width of ${widget.title}`}
        value={widget.w}
        className="w-28 [&_.field-select]:h-7 [&_.field-select]:text-xs"
        onChange={(event) => editing.onResize(Number(event.target.value))}
      >
        {WIDTHS.map((w) => (
          <option key={w.value} value={w.value}>
            {w.label}
          </option>
        ))}
      </Select>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Move ${widget.title} earlier`}
        disabled={editing.index === 0}
        onClick={() => editing.onMove(-1)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Move ${widget.title} later`}
        disabled={editing.index === editing.count - 1}
        onClick={() => editing.onMove(1)}
      >
        <ArrowDown aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${widget.title}`}
        onClick={editing.onRemove}
      >
        <X aria-hidden />
      </Button>
    </div>
  );
}

function useWidgetQuery(widget: Widget, projectId: string, range: DayRange, compare = false) {
  const { org, csrfToken } = useOrg();
  return useAnalyticsQuery(org.id, projectId, csrfToken, {
    ...widget.query,
    ...range,
    ...(compare ? { compare: 'previous_period' as const } : {}),
  });
}

function KpiWidget({
  widget,
  projectId,
  range,
}: {
  widget: Widget;
  projectId: string;
  range: DayRange;
}) {
  const result = useWidgetQuery(widget, projectId, range, true);
  return (
    <QueryState
      query={result}
      loading={<ChartSkeleton height={60} />}
      notFound={NOT_AVAILABLE}
      permission="read analytics"
    >
      {(data) =>
        hasAnyValue(data) ? (
          <ChartCard
            title={widget.title}
            footer={
              <Provenance
                source={data.meta.source}
                freshAt={data.meta.freshAt}
                isDemo={data.meta.isDemo}
                tentative={data.meta.tentative}
              />
            }
          >
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-3xl font-semibold tracking-tight text-fg tabular-nums">
                {formatMetricValue(data.metric.unit, resultTotal(data))}
              </span>
              <DeltaBadge
                value={resultChange(data)}
                better={BETTER[data.metric.better]}
                period="the previous period"
                needsData
              />
            </p>
            <p className="mt-1 text-2xs text-fg-3">{data.metric.definition}</p>
          </ChartCard>
        ) : (
          <ChartCard title={widget.title}>
            <p className="text-3xl font-semibold tracking-tight text-fg-4 tabular-nums">—</p>
            <AnalyticsEmptyLine reason={data.meta.emptyReason} projectId={projectId} />
          </ChartCard>
        )
      }
    </QueryState>
  );
}

function TableWidget({
  widget,
  projectId,
  range,
}: {
  widget: Widget;
  projectId: string;
  range: DayRange;
}) {
  const result = useWidgetQuery(widget, projectId, range, true);
  return (
    <QueryState
      query={result}
      loading={<ChartSkeleton height={120} />}
      notFound={NOT_AVAILABLE}
      permission="read analytics"
    >
      {(data) =>
        hasAnyValue(data) ? (
          <ChartCard
            title={widget.title}
            totalLabel={data.metric.label}
            total={formatMetricValue(data.metric.unit, resultTotal(data))}
            actions={
              <DeltaBadge
                value={resultChange(data)}
                better={BETTER[data.metric.better]}
                period="the previous period"
                needsData
              />
            }
            footer={
              <Provenance
                source={data.meta.source}
                freshAt={data.meta.freshAt}
                isDemo={data.meta.isDemo}
                tentative={data.meta.tentative}
              />
            }
          >
            <div className="max-h-72 overflow-y-auto">
              <ChartTable
                data={shapeSeries(data.series, widget.query.granularity, null)}
                unit={data.metric.unit}
              />
            </div>
          </ChartCard>
        ) : (
          <AnalyticsEmpty reason={data.meta.emptyReason} projectId={projectId} />
        )
      }
    </QueryState>
  );
}
