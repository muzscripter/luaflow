'use client';

import type { InsightMetricId } from '@luaflow/contracts';
import Link from 'next/link';
import { CalendarClock, FlaskConical, Wallet } from 'lucide-react';
import { useMemo } from 'react';
import { useOrg } from '@/components/app/org-context';
import {
  BrainBriefingCard,
  DashCard,
  MoreFold,
  InlineEmpty,
  RelativeTime,
  StatusLivePill,
  Timeline,
  type TimelineItem,
} from '@/components/dash';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { isActiveRun, useAgentRuns, useAgents } from '@/lib/agents';
import { cn } from '@/lib/cn';
import { useExperiments } from '@/lib/experimentation';
import { useProjectRevenue } from '@/lib/funding';
import { useStudioModules } from '@/lib/modules';
import { useEvents, PHASE_LABEL } from '@/lib/liveops';
import { useScheduled } from '@/lib/library';
import { timeAgo } from '@/lib/format';
import { useHealth } from '@/lib/queries';
import { useCommandCenter, useReleases } from '@/lib/work';
import { useTaskDrafts } from '@/components/work/task-drafts';
import { useExperience } from '../experience-context';
import {
  HoursPlayedKpi,
  MetricKpis,
  MetricTrend,
  useGameInsights,
  useMetricWindow,
} from '../game-metrics';
import { Scorecard } from '../scorecard';
import { PeriodCompare } from '../period-compare';
import { GoalsCard } from '../goals-card';
import { buildOverviewBriefing, isThumbnailExperiment } from '../overview-briefing';

const robux = (n: number) =>
  `R$ ${new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(n)}`;

/**
 * Game Overview: how doing → what changed → why/focus → what shipLua is doing → side panels.
 * Real data or clear empties with a next action. No invented studios or metrics.
 */
export function GameOverview({
  selected,
  onSelect,
  kpis,
}: {
  selected: InsightMetricId;
  onSelect: (id: InsightMetricId) => void;
  kpis: InsightMetricId[];
}) {
  return (
    <div className="space-y-4">
      <Scorecard />
      <GoalsCard />

      <section aria-labelledby="overview-how" className="space-y-2">
        <SectionLabel id="overview-how">How it’s doing</SectionLabel>
        <MetricKpis
          metrics={kpis}
          selected={selected}
          onSelect={onSelect}
          extra={<HoursPlayedKpi />}
          minTileWidth="8.5rem"
          withPercentiles
        />
      </section>

      <section aria-labelledby="overview-changed" className="space-y-2">
        <SectionLabel id="overview-changed">What changed</SectionLabel>
        <MetricTrend metrics={[selected]} kind="area" height={260} />
        <MoreFold
          foldKey="lf:game-overview-compare"
          label="Compare"
          hint="Two date ranges, or update vs update"
        >
          <PeriodCompare />
        </MoreFold>
      </section>

      <section aria-labelledby="overview-focus" className="space-y-2">
        <SectionLabel id="overview-focus">Why · focus</SectionLabel>
        <OverviewBriefing selected={selected} />
      </section>

      <section aria-labelledby="overview-shiplua" className="space-y-2">
        <SectionLabel id="overview-shiplua">What shipLua is doing</SectionLabel>
        <ShipLuaActivity />
      </section>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <HealthSummary />
        <RevenueOverviewPanel />
        <RecentReleases />
      </div>
      <MoreFold foldKey="lf:game-overview-more" hint="Scheduled events, thumbnail tests">
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <ScheduledEventsPanel />
          <ThumbnailExperimentsPanel />
        </div>
      </MoreFold>
    </div>
  );
}

function SectionLabel({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="text-2xs font-medium tracking-wide text-fg-3 uppercase">
      {children}
    </h2>
  );
}

function OverviewBriefing({ selected }: { selected: InsightMetricId }) {
  const { org, href: orgHref } = useOrg();
  const { project, href: gameHref } = useExperience();
  const center = useCommandCenter(org.id);
  const { data, metric } = useGameInsights();
  const { range, compare } = useMetricWindow();

  const attention = useMemo(() => {
    const items = center.data?.attention ?? [];
    return items.filter((item) => {
      if (item.target.type === 'finding') return item.target.projectId === project.id;
      if (item.target.type === 'event' || item.target.type === 'task') return true;
      if (item.target.type === 'release') return true;
      return true;
    });
  }, [center.data?.attention, project.id]);

  const metrics = useMemo(
    () =>
      (data?.metrics ?? []).map((m) => ({
        metric: m.metric,
        label: m.label,
        unit: m.unit,
        better: m.better,
        points: m.points,
      })),
    [data?.metrics],
  );

  const briefing = useMemo(
    () =>
      buildOverviewBriefing({
        attention,
        metrics,
        range,
        compare,
        gameHref,
        orgHref,
        aiHref: orgHref('/ai'),
      }),
    [attention, metrics, range, compare, gameHref, orgHref],
  );

  const chartId = briefing.chartMetric ?? selected;
  const chartMetric = metric(chartId);

  return (
    <BrainBriefingCard
      headline={briefing.headline}
      explanation={briefing.explanation}
      actions={briefing.actions}
      state={center.isPending || !data ? 'loading' : 'ready'}
      status={
        center.isPending
          ? { label: 'Reading studio', tone: 'accent', pulse: true }
          : attention.some((a) => a.level === 'critical')
            ? { label: 'Needs attention', tone: 'danger' }
            : { label: 'Monitoring', tone: 'ok' }
      }
      chart={
        // The "What changed" chart above already shows the selected metric; don't draw it twice.
        chartMetric && chartId !== selected ? (
          <MetricTrend
            metrics={[chartId]}
            title={chartMetric.label}
            subtitle="Linked from the briefing"
            height={180}
            kind="area"
          />
        ) : undefined
      }
    />
  );
}

function ShipLuaActivity() {
  const { org, href } = useOrg();
  const { project } = useExperience();
  const scheduled = useScheduled(org.id);
  const agents = useAgents(org.id);
  const runs = useAgentRuns(org.id, { projectId: project.id });
  const drafts = useTaskDrafts(org.id);

  const projectScheduled = (scheduled.data?.items ?? []).filter(
    (item) => item.project === null || item.project.id === project.id,
  );
  const activeRuns = (runs.data ?? []).filter((run) => isActiveRun(run.status));
  const pending = (drafts.data ?? []).filter((d) => d.status === 'PENDING');
  const awaitingFromAgents = projectScheduled.reduce((n, s) => n + s.pendingProposals, 0);
  const awaiting = pending.length + awaitingFromAgents;

  const loading = scheduled.isPending || agents.isPending || runs.isPending || drafts.isPending;

  if (loading) {
    return (
      <div className="flex flex-wrap gap-2" role="status" aria-label="Loading shipLua activity">
        <StatusLivePill label="Checking agents" tone="accent" pulse />
      </div>
    );
  }

  const empty = projectScheduled.length === 0 && activeRuns.length === 0 && awaiting === 0;

  return (
    <div className="rounded-lg bg-surface px-3 py-2.5 hairline shadow-panel">
      <div className="flex flex-wrap items-center gap-2">
        <StatusLivePill
          label={
            projectScheduled.some((s) => s.nextRunAt)
              ? `Scheduled · ${projectScheduled.filter((s) => s.nextRunAt).length}`
              : 'Nothing scheduled'
          }
          tone={projectScheduled.some((s) => s.nextRunAt) ? 'ok' : 'idle'}
          detail={
            projectScheduled.find((s) => s.nextRunAt)?.nextRunAt ? (
              <RelativeTime
                at={projectScheduled.find((s) => s.nextRunAt)!.nextRunAt!}
                prefix="next"
              />
            ) : undefined
          }
        />
        <StatusLivePill
          label={
            activeRuns.length > 0 ? `Running · ${activeRuns.length}` : 'No active investigation'
          }
          tone={activeRuns.length > 0 ? 'accent' : 'idle'}
          pulse={activeRuns.length > 0}
        />
        <StatusLivePill
          label={awaiting > 0 ? `Awaiting approval · ${awaiting}` : 'No approvals waiting'}
          tone={awaiting > 0 ? 'warn' : 'idle'}
        />
        <Link
          href={href('/operations')}
          className="ml-auto text-2xs text-fg-3 underline-offset-2 hover:text-fg hover:underline focus-visible:text-fg"
        >
          Approvals and runs
        </Link>
      </div>
      {empty ? (
        <p className="mt-2 text-xs text-fg-3">
          Schedule a studio watcher or ask Brain to investigate — progress here always comes from
          real job state, never a fake percentage.
        </p>
      ) : null}
    </div>
  );
}

function ScheduledEventsPanel() {
  const { org, href: orgHref } = useOrg();
  const { project } = useExperience();
  const events = useEvents(org.id);
  const items = (events.data ?? [])
    .filter((e) => e.project === null || e.project.id === project.id)
    .filter((e) => e.status === 'PLANNED' || e.phase === 'live' || e.phase === 'upcoming')
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 5)
    .map((e): TimelineItem => ({
      id: e.id,
      date: e.startsAt,
      title: e.name,
      detail: PHASE_LABEL[e.phase],
      tone: e.phase === 'live' ? 'ok' : 'accent',
      href: orgHref(`/liveops/${e.id}`),
    }));

  return (
    <DashCard
      title="Scheduled events"
      description="LiveOps on this game"
      actions={
        <Link href={orgHref('/liveops')} className="text-2xs text-fg-3 hover:text-fg">
          All events
        </Link>
      }
    >
      <Timeline
        items={items}
        state={events.isPending ? 'loading' : items.length === 0 ? 'empty' : 'ready'}
        stateTitle="No upcoming events"
        stateDetail="Plan a LiveOps event and it shows here with its phase."
        stateAction={
          <Button asChild variant="secondary" size="sm">
            <Link href={orgHref('/liveops')}>
              <CalendarClock aria-hidden className="size-3.5" />
              Open LiveOps
            </Link>
          </Button>
        }
      />
    </DashCard>
  );
}

function ThumbnailExperimentsPanel() {
  const { org } = useOrg();
  const { project, href } = useExperience();
  const experiments = useExperiments(org.id, project.id, 'ALL');
  const items = (experiments.data ?? []).filter(isThumbnailExperiment).slice(0, 6);

  return (
    <DashCard
      title="Thumbnail experiments"
      description="A/B tests that look like icon or thumbnail media"
      actions={
        <Link href={href('experiments')} className="text-2xs text-fg-3 hover:text-fg">
          All experiments
        </Link>
      }
    >
      {experiments.isPending ? (
        <p className="text-xs text-fg-3">Loading experiments…</p>
      ) : items.length === 0 ? (
        <InlineEmpty
          icon={FlaskConical}
          title="No thumbnail experiments yet"
          detail="When an experiment’s key, name, or variant values look like icons or image URLs, it appears here. Roblox has no dedicated thumbnail-test API in shipLua."
          action={
            <Button asChild variant="secondary" size="sm">
              <Link href={href('experiments/new')}>New experiment</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((exp) => {
            const media = exp.variants
              .map((v) => (typeof v.value === 'string' ? v.value : null))
              .find((v) => v && /^https?:\/\//i.test(v));
            return (
              <li key={exp.id}>
                <Link
                  href={href(`experiments/${exp.id}`)}
                  className={cn(
                    'block overflow-hidden rounded-md bg-surface-2 hairline transition-colors',
                    'hover:bg-surface-3 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset',
                  )}
                >
                  <div className="flex aspect-video items-center justify-center bg-surface-3">
                    {media ? (
                      // CDN URLs from the experiment config; not copied into shipLua storage.
                      <img src={media} alt="" className="size-full object-cover" />
                    ) : (
                      <FlaskConical aria-hidden className="size-5 text-fg-4" />
                    )}
                  </div>
                  <div className="px-2 py-1.5">
                    <p className="truncate text-2xs font-medium text-fg">{exp.name}</p>
                    <p className="truncate text-2xs text-fg-3">{exp.status}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </DashCard>
  );
}

function RevenueOverviewPanel() {
  const { org } = useOrg();
  const { project, href } = useExperience();
  const funding = useProjectRevenue(org.id, project.id);
  const modules = useStudioModules(org.id);
  // Link to Campaigns only while that module is on (shown until the list says otherwise).
  const campaignsOn = !modules.data?.some((m) => m.id === 'campaigns' && !m.enabled);
  const revenue = funding.data;

  return (
    <DashCard
      title="Revenue"
      description="Actual Roblox analytics — never estimated USD"
      actions={
        campaignsOn ? (
          <Link href={href('funding')} className="text-2xs text-fg-3 hover:text-fg">
            Campaigns
          </Link>
        ) : undefined
      }
    >
      {funding.isPending ? (
        <p className="text-xs text-fg-3">Loading revenue…</p>
      ) : !revenue ? (
        <InlineEmpty
          icon={Wallet}
          title="Revenue not loaded"
          detail={
            campaignsOn
              ? 'Open Campaigns once analytics are connected.'
              : 'Connect analytics to see revenue here.'
          }
          action={
            <Button asChild variant="secondary" size="sm">
              <Link href={campaignsOn ? href('funding') : href('integration')}>
                {campaignsOn ? 'Open Campaigns' : 'Check analytics'}
              </Link>
            </Button>
          }
        />
      ) : !revenue.available ? (
        <InlineEmpty
          icon={Wallet}
          title="No actual DailyRevenue yet"
          detail={revenue.disclaimer}
          action={
            <Button asChild variant="secondary" size="sm">
              <Link href={href('integration')}>Check analytics</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusLivePill label="Actual" tone="ok" detail={revenue.label} />
            {revenue.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-2xs text-fg-3">Lifetime (stored days)</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums">
                {revenue.lifetimeRobux === null ? '—' : robux(revenue.lifetimeRobux)}
              </dd>
            </div>
            <div>
              <dt className="text-2xs text-fg-3">Recent ({revenue.recentDays} days)</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums">
                {revenue.recentRobux === null ? '—' : robux(revenue.recentRobux)}
              </dd>
            </div>
          </dl>
          <p className="text-2xs text-fg-3">{revenue.disclaimer}</p>
          <p className="text-2xs text-fg-3">
            Estimated DevEx or USD conversions are not shown here — only actual Robux from Roblox
            DailyRevenue.
          </p>
        </div>
      )}
    </DashCard>
  );
}

function RecentReleases() {
  const { org, href } = useOrg();
  const { project } = useExperience();
  const releases = useReleases(org.id);
  const items = (releases.data ?? [])
    .filter((r) => r.releasedAt && (r.projectId === null || r.projectId === project.id))
    .sort((a, b) => (b.releasedAt ?? '').localeCompare(a.releasedAt ?? ''))
    .slice(0, 5)
    .map((r) => ({
      id: r.id,
      date: r.releasedAt!,
      title: r.name,
      tone: 'accent' as const,
      href: href(`/updates/${r.id}`),
    }));
  return (
    <DashCard
      title="Updates"
      description="Shipped updates, marked on the chart."
      actions={
        <Link href={href('/updates')} className="text-2xs text-fg-3 hover:text-fg">
          All updates
        </Link>
      }
    >
      <Timeline
        items={items}
        state={releases.isPending ? 'loading' : items.length === 0 ? 'empty' : 'ready'}
        stateTitle="No updates shipped yet"
        stateDetail="Mark an update as shipped and it appears here and on the chart."
      />
    </DashCard>
  );
}

function HealthSummary() {
  const { org } = useOrg();
  const { project, href } = useExperience();
  const health = useHealth(org.id, project.id);
  const report = health.data?.report;
  const items = (report?.alerts ?? []).map((alert, index): TimelineItem => ({
    id: `${alert.check}:${index}`,
    date: report?.finishedAt ?? report?.createdAt ?? new Date().toISOString(),
    title: alert.title,
    detail: alert.advice,
    tone: alert.severity === 'high' ? 'danger' : alert.severity === 'medium' ? 'warn' : 'idle',
    href: href('health'),
  }));
  return (
    <DashCard
      title="Health"
      description="Crashes, memory and frame rate checks from Roblox."
      actions={
        <Link href={href('health')} className="text-2xs text-fg-3 hover:text-fg">
          Open Health
        </Link>
      }
    >
      <Timeline
        items={items}
        state={
          health.isPending
            ? 'loading'
            : health.isError
              ? 'error'
              : !report
                ? 'empty'
                : items.length === 0
                  ? 'empty'
                  : 'ready'
        }
        stateTitle={report ? 'No health alerts' : 'Health not read yet'}
        stateDetail={
          report
            ? `Every check passed on the last read, ${timeAgo(report.createdAt)}.`
            : 'Open Health to read crash, memory and frame rate data.'
        }
      />
    </DashCard>
  );
}
