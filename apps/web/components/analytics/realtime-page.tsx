'use client';

import type { AnalyticsEnvironmentDto, RealtimeDto, SeriesDto } from '@luaflow/contracts';
import { useState, type ReactNode } from 'react';
import { AnalyticsTabs, useAnalyticsTab } from '@/components/analytics/analytics-tabs';
import { ChartCard, ChartSkeleton } from '@/components/analytics/chart-card';
import { AnalyticsEmpty } from '@/components/analytics/empty-reason';
import { KpiCard, KpiRow } from '@/components/analytics/kpi-card';
import { LiveEvents } from '@/components/analytics/live-events';
import { AnalyticsPageShell } from '@/components/analytics/page-shell';
import { PillGroup } from '@/components/analytics/pill-group';
import { Provenance } from '@/components/analytics/provenance';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { SdkStatusPanel } from '@/components/analytics/sdk-status';
import { ChartTable, TimeChart } from '@/components/analytics/time-chart';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { StatusDot } from '@/components/ui/misc';
import {
  ENVIRONMENT_OPTIONS,
  formatMetricValue,
  seriesTotal,
  shapeSeries,
  useRealtime,
} from '@/lib/analytics';
import { formatDateTime, formatNumber, timeAgo } from '@/lib/format';

const TABS = [
  { value: 'charts', label: 'Charts' },
  { value: 'events', label: 'Live events' },
  { value: 'sdk', label: 'SDK status' },
] as const;

/** The last 24 hours from SDK events, the live event debugger and SDK setup health. */
export function RealtimePage({ projectId }: { orgSlug: string; projectId: string }) {
  const { href } = useOrg();
  const tab = useAnalyticsTab(TABS);
  const [environment, setEnvironment] = useState<AnalyticsEnvironmentDto>('LIVE');
  return (
    <AnalyticsPageShell
      projectId={projectId}
      title="Realtime"
      info="The last 24 hours, hour by hour (UTC), computed by ShipLua from events your game servers send with the SDK. Charts refresh every 30 seconds while this page is open."
      actions={
        tab === 'charts' ? (
          <PillGroup
            label="Environment"
            options={ENVIRONMENT_OPTIONS}
            value={environment}
            onChange={setEnvironment}
          />
        ) : null
      }
      tabs={
        <AnalyticsTabs
          tabs={TABS}
          active={tab}
          base={href(`/experiences/${projectId}/realtime`)}
          label="Realtime"
        />
      }
    >
      {tab === 'charts' ? <RealtimeCharts projectId={projectId} environment={environment} /> : null}
      {tab === 'events' ? <LiveEvents projectId={projectId} /> : null}
      {tab === 'sdk' ? <SdkStatusPanel projectId={projectId} /> : null}
    </AnalyticsPageShell>
  );
}

function RealtimeSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading">
      {[0, 1, 2, 3].map((i) => (
        <ChartSkeleton key={i} height={160} />
      ))}
    </div>
  );
}

function RealtimeCharts({
  projectId,
  environment,
}: {
  projectId: string;
  environment: AnalyticsEnvironmentDto;
}) {
  const { org } = useOrg();
  const realtime = useRealtime(org.id, projectId, environment);
  return (
    <QueryState
      query={realtime}
      loading={<RealtimeSkeleton />}
      notFound={NOT_AVAILABLE}
      permission="read analytics"
    >
      {(data) =>
        data.lastEventAt === null ? (
          <AnalyticsEmpty reason="no_sdk" projectId={projectId} />
        ) : (
          <RealtimeView data={data} fetching={realtime.isFetching} />
        )
      }
    </QueryState>
  );
}

function RealtimeView({ data, fetching }: { data: RealtimeDto; fetching: boolean }) {
  const charts: {
    title: string;
    totalLabel: string;
    series: SeriesDto;
    unit: 'count' | 'robux';
    kind: 'line' | 'bar';
  }[] = [
    {
      title: 'Active users',
      totalLabel: 'Unique users',
      series: data.last24h.activeUsers,
      unit: 'count',
      kind: 'line',
    },
    {
      title: 'New users',
      totalLabel: 'New users',
      series: data.last24h.newUsers,
      unit: 'count',
      kind: 'bar',
    },
    {
      title: 'Returning users',
      totalLabel: 'Returning users',
      series: data.last24h.returningUsers,
      unit: 'count',
      kind: 'bar',
    },
    {
      title: 'Revenue',
      totalLabel: 'Total',
      series: data.last24h.revenue,
      unit: 'robux',
      kind: 'bar',
    },
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-3">
        <span className="flex items-center gap-1.5 text-fg-2">
          <StatusDot tone="ok" pulse />
          {data.environment === 'TEST' ? 'Test events' : 'Live events'}
        </span>
        {data.lastEventAt ? (
          <span title={formatDateTime(data.lastEventAt)}>
            Last event {timeAgo(data.lastEventAt)}
          </span>
        ) : null}
        <span aria-live="polite">
          {fetching ? 'Refreshing…' : `Refreshed ${timeAgo(data.generatedAt)}`}
        </span>
        <span>Auto refresh every 30 s</span>
      </div>
      <KpiRow>
        <KpiCard
          label="Active now"
          value={formatNumber(data.activeNow)}
          source="sdk"
          hint="Players with an event in the last 5 minutes"
        />
        <KpiCard
          label="Events, 24 h"
          value={formatMetricValue('count', seriesTotal(data.last24h.events))}
          source="sdk"
          spark={data.last24h.events.points.map((p) => p.value ?? 0)}
        />
        <KpiCard
          label="New users, 24 h"
          value={formatMetricValue('count', seriesTotal(data.last24h.newUsers))}
          source="sdk"
        />
        <KpiCard
          label="Revenue, 24 h"
          value={formatMetricValue('robux', seriesTotal(data.last24h.revenue))}
          source="sdk"
        />
      </KpiRow>
      <div className="grid gap-4 md:grid-cols-2">
        {charts.map((chart) => {
          const shaped = shapeSeries([chart.series], 'hour');
          return (
            <ChartCard
              key={chart.title}
              title={chart.title}
              totalLabel={chart.totalLabel}
              total={formatMetricValue(chart.unit, seriesTotal(chart.series))}
              table={<ChartTable data={shaped} unit={chart.unit} />}
              footer={
                <Provenance
                  source="sdk"
                  freshAt={data.lastEventAt}
                  freshLabel="Last event"
                  isDemo={false}
                  definition="Hourly buckets for the last 24 hours, UTC."
                />
              }
            >
              <TimeChart
                data={shaped}
                unit={chart.unit}
                kind={chart.kind}
                height={160}
                label={`${chart.title}, last 24 hours`}
              />
            </ChartCard>
          );
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <MiniTable
          title="Top events"
          empty="No events in the last 24 hours."
          head={['Event', 'Count']}
          rows={data.topEvents.map((e) => [
            <span key="n" className="font-mono text-[11px] text-fg">
              <span className="text-fg-3">{e.category}</span> {e.name}
            </span>,
            formatNumber(e.count),
          ])}
        />
        <MiniTable
          title="Players by place version"
          empty="No place versions reported."
          head={['Place version', 'Players']}
          rows={data.byPlaceVersion.map((v) => [
            v.placeVersion === null ? 'Unknown' : `v${v.placeVersion}`,
            formatNumber(v.users),
          ])}
        />
        <MiniTable
          title="Recent errors"
          empty="No error events in the last 24 hours."
          head={['Error', 'Count']}
          rows={data.recentErrors.map((e) => [
            <span key="n" className="block min-w-0">
              <span className="block truncate font-mono text-[11px] text-fg">{e.name}</span>
              <span className="text-2xs text-fg-3">{timeAgo(e.lastAt)}</span>
            </span>,
            formatNumber(e.count),
          ])}
        />
      </div>
    </div>
  );
}

function MiniTable({
  title,
  head,
  rows,
  empty,
}: {
  title: string;
  head: [string, string];
  rows: [ReactNode, ReactNode][];
  empty: string;
}) {
  return (
    <section className="min-w-0 rounded-lg bg-surface hairline shadow-panel">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-xs text-fg-3">{empty}</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-fg-3">
              <th className="px-4 py-1.5 font-normal">{head[0]}</th>
              <th className="px-4 py-1.5 text-right font-normal">{head[1]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 8).map((row, i) => (
              <tr key={i} className="border-t border-line">
                <td className="max-w-0 px-4 py-1.5 text-fg-2">{row[0]}</td>
                <td className="px-4 py-1.5 text-right text-fg tabular-nums">{row[1]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
