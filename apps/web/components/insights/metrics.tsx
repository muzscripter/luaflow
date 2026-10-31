'use client';

import type {
  InsightMetricDto,
  InsightsOverviewDto,
  ProjectDto,
  ReleaseDto,
} from '@luaflow/contracts';
import { ChevronRight, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AskAiButton } from '@/components/ai/ask-button';
import { HealthChart, type ChartMarker } from '@/components/app/health-chart';
import { AccessBadge, AccessDetail } from '@/components/insights/access';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { DeltaBadge } from '@/components/dash/delta-badge';
import { InsightIcon, insightSentiment } from '@/components/dash/insight-icon';
import { MetricIcon } from '@/components/dash/metric-icon';
import { metricFamily } from '@/components/dash/metric-meta';
import { Sparkline } from '@/components/ui/sparkline';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import {
  chartValue,
  formatMetric,
  useAnalyticsAccess,
  useInsights,
  useRefreshInsights,
  weekSentence,
} from '@/lib/insights';

/** A titled block on a rule, like the rest of the app. */
export function InsightSection({
  title,
  note,
  aside,
  children,
  id,
}: {
  title: string;
  note?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="scroll-mt-20">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-fg">{title}</h2>
          {note ? <p className="mt-0.5 text-xs text-fg-3">{note}</p> : null}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

/**
 * Roblox's numbers for one experience, read by shipLua and stored: a few plain sentences first,
 * then one tile per metric, then the chosen metric on a chart with releases marked. How the
 * numbers were read stays behind "How these numbers were read".
 */
export function MetricsOverview({
  project,
  shipped,
  selected,
  onSelect,
}: {
  project: ProjectDto;
  shipped: ReleaseDto[];
  selected: string | null;
  onSelect: (metric: string) => void;
}) {
  const { org } = useOrg();
  const insights = useInsights(org.id, project.id);
  return (
    <QueryState query={insights} permission="read analytics">
      {(data) => (
        <Overview
          data={data}
          project={project}
          shipped={shipped}
          selected={selected}
          onSelect={onSelect}
        />
      )}
    </QueryState>
  );
}

function Overview({
  data,
  project,
  shipped,
  selected,
  onSelect,
}: {
  data: InsightsOverviewDto;
  project: ProjectDto;
  shipped: ReleaseDto[];
  selected: string | null;
  onSelect: (metric: string) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const toast = useToast();
  const refresh = useRefreshInsights(org.id, csrfToken);
  const ready = data.availability.state === 'ready';
  const withData = data.metrics.filter((m) => m.points.length > 0);
  const lastRead = data.metrics
    .map((m) => m.fetch?.fetchedAt)
    .filter((v): v is string => Boolean(v))
    .sort()
    .at(-1);
  const active =
    data.metrics.find((m) => m.metric === selected && m.points.length > 0) ?? withData[0];

  const refreshButton =
    ready && can('health.refresh') ? (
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
        {data.refreshing ? 'Reading Roblox' : 'Read again'}
      </Button>
    ) : null;

  const aside = (
    <span className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
      {data.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
      {lastRead ? <span>Read {timeAgo(lastRead)}</span> : null}
      {refreshButton}
    </span>
  );

  if (!ready || withData.length === 0) {
    return (
      <InsightSection title="This week in numbers" aside={aside}>
        <div className="border-t border-line py-4 text-sm text-fg-2">
          {!ready ? (
            <ProjectAccess projectId={project.id} fallback={data.availability.detail} />
          ) : data.refreshing ? (
            'shipLua is reading this experience’s analytics from Roblox. This takes a minute.'
          ) : (
            'Nothing read from Roblox yet. Read it now, and shipLua keeps it fresh every day after that.'
          )}
        </div>
      </InsightSection>
    );
  }

  // Worse moves first: those are the ones worth a look.
  const rank = { worse: 0, better: 1, steady: 2, unknown: 3 } as const;
  const headlines = [...withData].sort((a, b) => rank[a.trend] - rank[b.trend]).slice(0, 3);

  return (
    <div className="space-y-8">
      <InsightSection
        title="This week in numbers"
        note="The last 7 days Roblox reported, against the 7 before."
        aside={aside}
      >
        <ul className="space-y-1.5 border-t border-line pt-3 text-sm text-fg-2">
          {headlines.map((metric) => (
            <li key={metric.metric} className="flex gap-2">
              <InsightIcon sentiment={insightSentiment(metric.trend)} className="mt-px" />
              <span>
                {weekSentence(metric)}
                {metric.tentative ? ' Some of these days may still change in Roblox.' : ''}
              </span>
            </li>
          ))}
        </ul>
        <ul className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line hairline md:grid-cols-4">
          {withData.map((metric) => (
            <li key={metric.metric} className="bg-surface">
              <MetricTile
                metric={metric}
                active={metric.metric === active?.metric}
                onSelect={() => onSelect(metric.metric)}
              />
            </li>
          ))}
          {withData.length % 2 === 1 ? <li aria-hidden className="bg-surface" /> : null}
        </ul>
      </InsightSection>
      {active ? (
        <MetricDetail metric={active} project={project} shipped={shipped} isMock={data.isMock} />
      ) : null}
      <Benchmarks data={data} />
      <ReadDetails data={data} />
    </div>
  );
}

function MetricTile({
  metric,
  active,
  onSelect,
}: {
  metric: InsightMetricDto;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn(
        'flex h-full w-full flex-col gap-1 px-3 py-3 text-left transition-colors hover:bg-surface-2',
        active && 'bg-surface-2 shadow-[inset_0_-2px_0_var(--color-brand)]',
      )}
    >
      <span className="flex items-center gap-1.5 text-xs text-fg-3">
        <MetricIcon family={metricFamily(metric.metric)} />
        {metric.label}
      </span>
      <span className="flex items-end justify-between gap-2">
        <span className="text-lg font-semibold tracking-tight text-fg tabular-nums">
          {formatMetric(metric.unit, metric.recent)}
        </span>
        <Sparkline
          values={metric.points.slice(-14).map((p) => chartValue(metric.unit, p.value))}
          width={64}
          height={22}
        />
      </span>
      <span className="flex flex-wrap items-center gap-x-1.5 text-2xs text-fg-3 tabular-nums">
        {metric.change === null ? (
          'Not enough days to compare'
        ) : (
          <>
            <DeltaBadge value={metric.change} better={metric.better} period="the 7 days before" />
            vs last week
          </>
        )}
        {metric.tentative ? <span>· provisional</span> : null}
      </span>
    </button>
  );
}

/** Releases shipped on a chart day, matched by the chart's MM-DD labels. */
function markersFor(labels: string[], shipped: ReleaseDto[]): ChartMarker[] {
  const markers: ChartMarker[] = [];
  for (const release of shipped) {
    if (!release.releasedAt) continue;
    const index = labels.indexOf(release.releasedAt.slice(5, 10));
    if (index >= 0 && !markers.some((m) => m.index === index)) {
      markers.push({ index, label: release.name });
    }
  }
  return markers;
}

function MetricDetail({
  metric,
  project,
  shipped,
  isMock,
}: {
  metric: InsightMetricDto;
  project: ProjectDto;
  shipped: ReleaseDto[];
  isMock: boolean;
}) {
  const points = metric.points.map((p) => ({
    label: p.date.slice(5),
    value: chartValue(metric.unit, p.value),
  }));
  const labels = points.map((p) => p.label);
  const question = `Look at ${metric.label.toLowerCase()} for ${project.name} over the last few weeks. What changed, which updates or events line up with it, and what should we check first? Keep what was measured apart from what might explain it.`;
  return (
    <InsightSection
      id="metric"
      title={metric.label}
      note={metric.description}
      aside={<AskAiButton question={question} projectId={project.id} />}
    >
      <HealthChart
        chart={{
          id: metric.metric,
          title: `${metric.label}, daily${metric.unit === 'share' ? ' (%)' : ''}`,
          kind: metric.metric === 'DailyActiveUsers' || metric.unit === 'robux' ? 'bar' : 'line',
          unit: metric.unit,
          points,
          markIndex: null,
          note: `Dashed lines mark the day an update shipped. A line up with a change shows timing, not a cause.${
            isMock ? ' Demo numbers, not from Roblox.' : ''
          }`,
        }}
        markers={markersFor(labels, shipped)}
      />
    </InsightSection>
  );
}

/** Roblox labels its benchmarks API experimental, and so does every view of it here. */
function Benchmarks({ data }: { data: InsightsOverviewDto }) {
  if (data.benchmarks.length === 0) return null;
  return (
    <InsightSection
      title="Compared with similar experiences"
      note="From Roblox's benchmarks, an experimental API: the values may change or go away."
    >
      <div className="overflow-x-auto rounded-lg hairline">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-fg-3">
              <th className="px-3 py-2 font-normal">Metric</th>
              <th className="px-3 py-2 text-right font-normal">This experience</th>
              <th className="px-3 py-2 text-right font-normal">Typical (median)</th>
            </tr>
          </thead>
          <tbody>
            {data.benchmarks.map((benchmark) => {
              const metric = data.metrics.find((m) => m.metric === benchmark.metric);
              const median = benchmark.percentiles.find((p) => p.percentile === '50');
              if (!metric) return null;
              return (
                <tr key={benchmark.metric} className="border-t border-line">
                  <td className="px-3 py-2 text-fg-2">{benchmark.label}</td>
                  <td className="px-3 py-2 text-right text-fg tabular-nums">
                    {formatMetric(metric.unit, metric.recent)}
                  </td>
                  <td className="px-3 py-2 text-right text-fg-2 tabular-nums">
                    {median ? formatMetric(metric.unit, median.value) : 'Not given'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </InsightSection>
  );
}

const outcomeText = {
  OK: 'Read',
  EMPTY: 'Roblox had no data',
  UNAVAILABLE: 'Not available for this experience',
  ERROR: 'Failed',
} as const;

/** The technical part: where each number came from and when. Closed by default. */
function ReadDetails({ data }: { data: InsightsOverviewDto }) {
  return (
    <details className="group rounded-lg hairline">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm text-fg-2 hover:text-fg">
        <ChevronRight
          aria-hidden
          className="size-4 text-fg-3 transition-transform group-open:rotate-90"
        />
        How these numbers were read
      </summary>
      <div className="space-y-3 border-t border-line px-3 py-3 text-xs text-fg-2">
        <p className="max-w-2xl">
          shipLua reads Roblox&apos;s Analytics Query API with the connection on Integrations, one
          value per day, and keeps a copy so pages and AI answers never wait on Roblox. Roblox marks
          some recent days as projected or not statistically significant; those are labelled
          provisional. Crash data is kept by Roblox for 28 days, the rest much longer.
          {data.isMock ? ' These are demo numbers from a labelled mock connection.' : ''}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px]">
            <thead>
              <tr className="text-left text-fg-3">
                <th className="py-1 pr-3 font-normal">Roblox metric</th>
                <th className="py-1 pr-3 font-normal">Days kept</th>
                <th className="py-1 pr-3 font-normal">Provisional days</th>
                <th className="py-1 font-normal">Last read</th>
              </tr>
            </thead>
            <tbody>
              {data.metrics.map((metric) => (
                <tr key={metric.metric} className="border-t border-line">
                  <td className="py-1.5 pr-3 font-mono text-[11px] text-fg">{metric.metric}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{metric.points.length}</td>
                  <td className="py-1.5 pr-3 tabular-nums">
                    {metric.points.filter((p) => p.status !== null && p.status !== 'Valid').length}
                  </td>
                  <td className="py-1.5">
                    {metric.fetch ? (
                      <>
                        {outcomeText[metric.fetch.outcome]},{' '}
                        {formatDateTime(metric.fetch.fetchedAt)}
                        {metric.fetch.errorMessage ? (
                          <span className="block text-fg-3">{metric.fetch.errorMessage}</span>
                        ) : null}
                      </>
                    ) : (
                      'Not read yet'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}

/** Why analytics cannot be read yet for one experience, with who approves and what to do. */
function ProjectAccess({ projectId, fallback }: { projectId: string; fallback: string }) {
  const { org, href } = useOrg();
  const access = useAnalyticsAccess(org.id);
  const row = access.data?.find((r) => r.project.id === projectId);
  if (!row) {
    return (
      <>
        {fallback}{' '}
        <Link
          href={href(`/experiences/${projectId}/integration`)}
          className="text-fg underline underline-offset-4"
        >
          Connect this game
        </Link>
      </>
    );
  }
  return (
    <div className="space-y-2">
      <AccessBadge state={row.state} />
      <AccessDetail row={row} compact />
    </div>
  );
}
