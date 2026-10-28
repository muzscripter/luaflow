'use client';

import {
  AnalyticsQuerySchema,
  EVENT_CATEGORIES,
  SPLIT_DIMENSIONS,
  type AnalyticsQuery,
  type EventCategory,
  type MetricDefinitionDto,
} from '@luaflow/contracts';
import { Bookmark, Compass } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useDeferredValue, useId, useState } from 'react';
import { ChartSkeleton } from '@/components/analytics/chart-card';
import { ControlsPanel, FiltersEditor, usableFilters } from '@/components/analytics/controls-panel';
import {
  ControlField,
  ControlsRow,
  DateRangeSelect,
} from '@/components/analytics/date-range-select';
import { SaveDialog } from '@/components/analytics/dialog';
import { MetricSelect } from '@/components/analytics/metric-select';
import { AnalyticsPageShell } from '@/components/analytics/page-shell';
import { NOT_AVAILABLE, QueryResultChart } from '@/components/analytics/query-chart';
import { SplitSelect } from '@/components/analytics/split-select';
import { ChartTable, type ChartKind } from '@/components/analytics/time-chart';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import {
  defaultRange,
  hasAnyValue,
  isDay,
  resolveRange,
  shapeSeries,
  useAnalyticsQuery,
  useMetricCatalog,
  useSaveAnalysis,
  useSavedAnalyses,
  type AnalyticsQueryInput,
  type DateRangeState,
} from '@/lib/analytics';

interface ExploreState {
  metric: string;
  category: EventCategory;
  name: string;
  range: DateRangeState;
  granularity: 'hour' | 'day';
  split: (typeof SPLIT_DIMENSIONS)[number];
  filters: AnalyticsQuery['filters'];
  compare: boolean;
  environment: 'LIVE' | 'TEST';
  chart: ChartKind;
}

const CHARTS: { value: ChartKind; label: string }[] = [
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'bar', label: 'Bars' },
  { value: 'stacked', label: 'Stacked bars' },
];

function initialState(params: URLSearchParams): ExploreState {
  const from = params.get('from');
  const to = params.get('to');
  const category = params.get('category');
  const range =
    isDay(from) && isDay(to)
      ? { preset: 'custom' as const, from, to, includeToday: false }
      : defaultRange('14d');
  return {
    metric: params.get('metric') ?? 'sdk.active_users',
    category: (EVENT_CATEGORIES as readonly string[]).includes(category ?? '')
      ? (category as EventCategory)
      : 'design',
    name: params.get('name') ?? '',
    range,
    granularity: 'day',
    split: 'none',
    filters: [],
    compare: false,
    environment: 'LIVE',
    chart: 'line',
  };
}

/** The query as the API takes it, from the builder's state. */
export function toQuery(
  state: ExploreState,
  metric: MetricDefinitionDto | undefined,
): AnalyticsQueryInput {
  const { from, to } = resolveRange(state.range);
  return {
    metric: state.metric as AnalyticsQuery['metric'],
    ...(metric?.needsEvent
      ? { event: { category: state.category, ...(state.name ? { name: state.name } : {}) } }
      : {}),
    from,
    to,
    granularity: state.granularity,
    split: state.split,
    filters: usableFilters(state.filters),
    compare: state.compare ? 'previous_period' : 'none',
    environment: state.environment,
  };
}

/** Any metric, split, filtered and compared, as a chart and a table; saveable as a view. */
export function ExplorePage({ projectId }: { orgSlug: string; projectId: string }) {
  const { org } = useOrg();
  const catalog = useMetricCatalog(org.id, projectId);
  return (
    <AnalyticsPageShell
      projectId={projectId}
      title="Explore"
      info="Pick a metric from Roblox or from ShipLua SDK events, then split, filter and compare it. Every day is a UTC day. Save a query to reuse it on a dashboard."
    >
      <QueryState
        query={catalog}
        loading={<ChartSkeleton height={260} />}
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(metrics) =>
          metrics.length === 0 ? (
            <EmptyState icon={Compass} title="No metrics available yet">
              Connect Roblox or add the ShipLua SDK to see metrics here.
            </EmptyState>
          ) : (
            <Explorer projectId={projectId} metrics={metrics} />
          )
        }
      </QueryState>
    </AnalyticsPageShell>
  );
}

function Explorer({ projectId, metrics }: { projectId: string; metrics: MetricDefinitionDto[] }) {
  const { org, csrfToken, can } = useOrg();
  const id = useId();
  const toast = useToast();
  const params = useSearchParams();
  const [state, setState] = useState<ExploreState>(() => {
    const initial = initialState(new URLSearchParams(params.toString()));
    return metrics.some((m) => m.id === initial.metric)
      ? initial
      : { ...initial, metric: metrics[0]?.id ?? initial.metric };
  });
  const set = (patch: Partial<ExploreState>) => setState((s) => ({ ...s, ...patch }));
  const metric = metrics.find((m) => m.id === state.metric);
  const deferredName = useDeferredValue(state.name);
  const query = toQuery({ ...state, name: deferredName }, metric);
  const result = useAnalyticsQuery(org.id, projectId, csrfToken, query);
  const saved = useSavedAnalyses(org.id, projectId);
  const save = useSaveAnalysis(org.id, projectId, csrfToken);
  const savedQueries = (saved.data ?? []).filter((s) => s.kind === 'QUERY');
  const splits = [
    'none',
    ...SPLIT_DIMENSIONS.filter((d) => d !== 'none' && metric?.splits.includes(d)),
  ] as ExploreState['split'][];

  function onMetric(next: MetricDefinitionDto) {
    set({
      metric: next.id,
      split: next.splits.includes(state.split) ? state.split : 'none',
      ...(next.source === 'roblox' ? { granularity: 'day' as const } : {}),
    });
  }

  function loadSaved(analysisId: string) {
    const item = savedQueries.find((s) => s.id === analysisId);
    const parsed = AnalyticsQuerySchema.safeParse(item?.definition);
    if (!parsed.success) {
      toast({
        title: 'That saved query could not be opened',
        description: 'It uses fields this page does not know.',
      });
      return;
    }
    const q = parsed.data;
    set({
      metric: q.metric,
      category: q.event?.category ?? state.category,
      name: q.event?.name ?? '',
      range: { preset: 'custom', from: q.from, to: q.to, includeToday: false },
      granularity: q.granularity,
      split: q.split,
      filters: q.filters,
      compare: q.compare === 'previous_period',
      environment: q.environment,
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <ControlsRow>
          <MetricSelect metrics={metrics} value={state.metric} onChange={onMetric} />
          <DateRangeSelect value={state.range} onChange={(range) => set({ range })} />
          <ControlField label="Granularity" htmlFor={`${id}-gran`} className="w-28">
            <Select
              id={`${id}-gran`}
              value={state.granularity}
              onChange={(event) => set({ granularity: event.target.value as 'hour' | 'day' })}
            >
              <option value="day">Daily</option>
              {metric?.source === 'sdk' ? <option value="hour">Hourly</option> : null}
            </Select>
          </ControlField>
          <SplitSelect value={state.split} options={splits} onChange={(split) => set({ split })} />
          <label className="flex h-8 cursor-pointer items-center gap-2 text-xs text-fg-2">
            <input
              type="checkbox"
              checked={state.compare}
              onChange={(event) => set({ compare: event.target.checked })}
              className="size-4 accent-[var(--color-accent)]"
            />
            Compare with previous period
          </label>
        </ControlsRow>
        <div className="flex flex-wrap items-end gap-2 [&_.field-select]:h-8 [&_.field-select]:text-xs">
          {savedQueries.length > 0 ? (
            <Select
              aria-label="Open a saved query"
              value=""
              className="w-44"
              onChange={(event) => loadSaved(event.target.value)}
            >
              <option value="">Saved queries…</option>
              {savedQueries.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          ) : null}
          {can('analytics.save') ? (
            <SaveDialog
              title="Save query"
              description="Saved queries can be reopened here and added to dashboards."
              defaultName={metric?.label ?? ''}
              trigger={
                <Button size="sm" variant="secondary">
                  <Bookmark aria-hidden />
                  Save query
                </Button>
              }
              onSave={({ name, visibility }) =>
                save.mutateAsync({
                  kind: 'QUERY',
                  name,
                  visibility,
                  definition: AnalyticsQuerySchema.parse(query),
                })
              }
            />
          ) : null}
        </div>
      </div>
      <ControlsPanel
        sections={[
          {
            id: 'triggers',
            title: 'Triggers',
            content: metric?.needsEvent ? (
              <div className="flex flex-wrap items-end gap-3 [&_input]:h-8 [&_input]:text-xs [&_.field-select]:h-8 [&_.field-select]:text-xs">
                <ControlField label="Event category" htmlFor={`${id}-cat`} className="w-36">
                  <Select
                    id={`${id}-cat`}
                    value={state.category}
                    onChange={(event) => set({ category: event.target.value as EventCategory })}
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </ControlField>
                <ControlField label="Event name (prefix)" htmlFor={`${id}-name`} className="w-56">
                  <Input
                    id={`${id}-name`}
                    value={state.name}
                    maxLength={160}
                    placeholder="Shop:Purchase"
                    onChange={(event) => set({ name: event.target.value })}
                  />
                </ControlField>
              </div>
            ) : (
              <p className="text-xs text-fg-3">
                {metric?.label ?? 'This metric'} is counted from every session, so it needs no
                trigger event.
              </p>
            ),
          },
          {
            id: 'filters',
            title: 'Global filters',
            count: usableFilters(state.filters).length,
            content: (
              <FiltersEditor filters={state.filters} onChange={(filters) => set({ filters })} />
            ),
          },
          {
            id: 'display',
            title: 'Display',
            content: (
              <div className="flex flex-wrap items-end gap-3 [&_.field-select]:h-8 [&_.field-select]:text-xs">
                <ControlField label="Chart" htmlFor={`${id}-chart`} className="w-36">
                  <Select
                    id={`${id}-chart`}
                    value={state.chart}
                    onChange={(event) => set({ chart: event.target.value as ChartKind })}
                  >
                    {CHARTS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </ControlField>
                {metric?.source === 'sdk' ? (
                  <ControlField label="Environment" htmlFor={`${id}-env`} className="w-28">
                    <Select
                      id={`${id}-env`}
                      value={state.environment}
                      onChange={(event) =>
                        set({ environment: event.target.value as 'LIVE' | 'TEST' })
                      }
                    >
                      <option value="LIVE">Live</option>
                      <option value="TEST">Test</option>
                    </Select>
                  </ControlField>
                ) : null}
              </div>
            ),
          },
        ]}
      />
      <QueryState
        query={result}
        loading={<ChartSkeleton height={260} />}
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(data) => (
          <div
            className={result.isFetching ? 'space-y-4 opacity-70 transition-opacity' : 'space-y-4'}
          >
            <QueryResultChart
              data={data}
              projectId={projectId}
              title={
                metric?.needsEvent && state.name
                  ? `${data.metric.label}: ${state.category} ${state.name}`
                  : data.metric.label
              }
              kind={state.chart === 'stacked' && state.split === 'none' ? 'bar' : state.chart}
              height={260}
              granularity={state.granularity}
            />
            {hasAnyValue(data) ? (
              <section className="rounded-lg bg-surface p-4 hairline">
                <h2 className="mb-2 text-sm font-medium">Values</h2>
                <ChartTable
                  data={shapeSeries(data.series, state.granularity, data.compare)}
                  unit={data.metric.unit}
                />
              </section>
            ) : null}
          </div>
        )}
      </QueryState>
    </div>
  );
}
