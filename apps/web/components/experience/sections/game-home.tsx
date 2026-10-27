'use client';

import { Check, Eye, Loader2, Settings, Star, ThumbsUp } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import type { InsightMetricId } from '@luaflow/contracts';
import { pageWidth } from '@/components/app/page-header';
import { AppWaves } from '@/components/app/app-waves';
import { useLiveStats } from '@/components/app/game-cards';
import { DashCard, Timeline, type TimelineItem } from '@/components/dash';
import { AnomalyList } from '@/components/analytics/anomalies-page';
import { AdReadiness } from '@/components/insights/ads';
import { AlertWebhook } from '@/components/insights/alerts';
import { WorthAsking } from '@/components/insights/experience-insights';
import { StatusDot } from '@/components/ui/misc';
import { timeAgo } from '@/lib/format';
import { useHealth } from '@/lib/queries';
import { useReleases } from '@/lib/work';
import { PinButton } from '@/components/library/pin-button';
import { ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CardSpotlight } from '@/components/ui/card-spotlight';
import { SegmentedTabs, type SegmentedTab } from '@/components/ui/segmented-tabs';
import { cn } from '@/lib/cn';
import { useExperience } from '../experience-context';
import { GameIcon } from '../game-icon';
import { ConnectPreview } from '../previews';
import {
  AnalyticsGate,
  GameFilterBar,
  GameFilters,
  InsightsStatus,
  BenchmarksCard,
  HoursPlayedKpi,
  MetricKpis,
  MetricTrend,
  useGameInsights,
} from '../game-metrics';
import { useSetupStatus } from '../setup-status';
import { ReviewSummary } from './reviews';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

type HomeTab = 'overview' | 'analytics' | 'reports' | 'notifications';
const TABS: SegmentedTab<HomeTab>[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'analytics', label: 'Analytics' },
  { value: 'reports', label: 'Reports' },
  { value: 'notifications', label: 'Notifications' },
];

const KPIS: InsightMetricId[] = [
  'DailyActiveUsers',
  'PeakConcurrentPlayers',
  'ForwardD1Retention',
  'ForwardD7Retention',
  'AverageSessionLengthMinutes',
  'ClientCrashRate15m',
  'DailyRevenue',
];

/** The game's front page: who it is, then either how to connect it or its numbers. */
export function GameHomePage() {
  const { project } = useExperience();
  const status = useSetupStatus();
  return (
    <GameFilters>
      <GameHeader connected={status.analytics.connected} />
      <PageBody width="wide" className="space-y-6">
        {status.analytics.failed ? (
          <ErrorState
            title="Couldn’t check this game’s analytics connection"
            action={
              <Button variant="secondary" size="sm" onClick={status.analytics.retry}>
                Try again
              </Button>
            }
          >
            ShipLua’s own request failed, not Roblox. Your data is safe.
          </ErrorState>
        ) : status.pending ? (
          <LoadingState />
        ) : status.analytics.connected ? (
          <Numbers />
        ) : (
          <ConnectGame />
        )}
        {project.lastAudit ? <ReviewSummary project={project} /> : null}
      </PageBody>
    </GameFilters>
  );
}

/** Name, live players and universe on one line; range and read state under it once connected. */
function GameHeader({ connected }: { connected: boolean }) {
  const { org } = useOrg();
  const { project, href } = useExperience();
  const { data } = useGameInsights();
  const live = useLiveStats(org.id).data?.items.find((item) => item.projectId === project.id);
  return (
    <header className="border-b border-line">
      <div className={cn(pageWidth('wide'), 'pt-5 pb-3')}>
        <div className="flex items-center gap-3">
          <GameIcon project={project} className="size-9 rounded-lg text-sm" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold tracking-[-0.015em]">{project.name}</h1>
            <dl className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <div className="flex items-center gap-1.5">
                <dt className="sr-only">Playing now</dt>
                <dd className="flex items-center gap-1.5 text-fg-2">
                  <StatusDot tone={live?.playing ? 'ok' : 'idle'} pulse={Boolean(live?.playing)} />
                  {live?.playing !== null && live?.playing !== undefined
                    ? `${live.playing.toLocaleString('en')} playing now`
                    : 'Live players unknown'}
                </dd>
              </div>
              {live?.likeRatio !== null && live?.likeRatio !== undefined ? (
                <div className="flex items-center gap-1 text-fg-2">
                  <dt>
                    <ThumbsUp aria-hidden className="size-3 text-fg-3" />
                    <span className="sr-only">Liked by</span>
                  </dt>
                  <dd className="tabular-nums">{Math.round(live.likeRatio * 100)}%</dd>
                </div>
              ) : null}
              {live?.favorites !== null && live?.favorites !== undefined ? (
                <div className="flex items-center gap-1 text-fg-2">
                  <dt>
                    <Star aria-hidden className="size-3 text-fg-3" />
                    <span className="sr-only">Favorites</span>
                  </dt>
                  <dd className="tabular-nums">{compact.format(live.favorites)}</dd>
                </div>
              ) : null}
              {live?.visits !== null && live?.visits !== undefined ? (
                <div className="flex items-center gap-1 text-fg-2">
                  <dt>
                    <Eye aria-hidden className="size-3 text-fg-3" />
                    <span className="sr-only">Visits</span>
                  </dt>
                  <dd className="tabular-nums">{compact.format(live.visits)}</dd>
                </div>
              ) : null}
              <div className="flex items-center gap-1.5">
                <dt className="text-fg-3">Universe</dt>
                <dd className="font-mono text-fg-2">{project.robloxUniverseId ?? 'Not linked'}</dd>
              </div>
              {project.status === 'ARCHIVED' ? <dd className="text-warn">Archived</dd> : null}
            </dl>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <PinButton kind="experience" id={project.id} />
            <Button asChild variant="ghost" size="sm">
              <Link href={href('settings')}>
                <Settings aria-hidden />
                <span className="sr-only">Game settings</span>
              </Link>
            </Button>
          </div>
        </div>
        {connected ? (
          <div className="mt-4">
            <GameFilterBar right={<InsightsStatus data={data} />} />
          </div>
        ) : null}
      </div>
    </header>
  );
}

/**
 * Roblox's numbers for this game in four tabs, kept in the URL: Overview (KPI strip that picks
 * the charted metric, the chart, releases, health), Analytics (retention, revenue, engagement and
 * peak trends), Reports (questions worth asking, ads and acquisition) and Notifications
 * (unusual days and Roblox alerts).
 */
function Numbers() {
  const { project, href } = useExperience();
  const params = useSearchParams();
  const router = useRouter();
  const { metric } = useGameInsights();
  const reduce = useReducedMotion();
  const asked = params.get('metric') as InsightMetricId | null;
  const selected =
    KPIS.find((id) => id === asked && (metric(id)?.points.length ?? 0) > 0) ??
    KPIS.find((id) => (metric(id)?.points.length ?? 0) > 0) ??
    'DailyActiveUsers';
  const select = (id: InsightMetricId) => {
    const next = new URLSearchParams(params.toString());
    next.set('metric', id);
    router.replace(`${href()}?${next.toString()}`, { scroll: false });
  };
  const tab = TABS.find((t) => t.value === params.get('tab'))?.value ?? 'overview';
  const pickTab = (value: HomeTab) => {
    const next = new URLSearchParams(params.toString());
    if (value === 'overview') next.delete('tab');
    else next.set('tab', value);
    const query = next.toString();
    router.replace(query ? `${href()}?${query}` : href(), { scroll: false });
  };
  return (
    <AnalyticsGate>
      <div className="space-y-6">
        <SegmentedTabs tabs={TABS} value={tab} onChange={pickTab} label="Game dashboard" />
        <motion.div
          key={tab}
          role="tabpanel"
          aria-label={TABS.find((t) => t.value === tab)?.label}
          initial={reduce ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-6"
        >
          {tab === 'overview' ? (
            <>
              <MetricKpis
                metrics={KPIS}
                selected={selected}
                onSelect={select}
                extra={<HoursPlayedKpi />}
                minTileWidth="8.5rem"
              />
              <MetricTrend metrics={[selected]} kind="area" height={280} />
              <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
                <RecentReleases />
                <HealthSummary />
                <BenchmarksCard />
              </div>
            </>
          ) : tab === 'analytics' ? (
            <div className="grid gap-6 xl:grid-cols-2">
              <MetricTrend
                metrics={['ForwardD1Retention', 'ForwardD7Retention', 'ForwardD30Retention']}
                title="Retention"
                subtitle="Share of a day’s new players who came back 1, 7 and 30 days later."
                height={260}
              />
              <MetricTrend
                metrics={['DailyRevenue']}
                title="Revenue"
                subtitle="Robux spent in the game each day."
                kind="area"
                height={260}
              />
              <MetricTrend
                metrics={['AverageSessionLengthMinutes', 'AveragePlayTimeMinutesPerDAU']}
                title="Engagement"
                subtitle="Minutes per session, and minutes played per daily player."
                height={260}
              />
              <MetricTrend
                metrics={['PeakConcurrentPlayers']}
                title="Peak players"
                subtitle="Most players in the game at once, each day."
                kind="area"
                height={260}
              />
            </div>
          ) : tab === 'reports' ? (
            <>
              <WorthAsking project={project} />
              <AdReadiness project={project} />
            </>
          ) : (
            <>
              <AnomalyList projectId={project.id} />
              <AlertWebhook project={project} />
            </>
          )}
        </motion.div>
      </div>
    </AnalyticsGate>
  );
}

/** Releases of this game, newest first; each is a marker on the chart above. */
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
      href: href(`/releases/${r.id}`),
    }));
  return (
    <DashCard
      title="Releases"
      description="Shipped updates, marked on the chart."
      actions={
        <Link href={href('/releases')} className="text-2xs text-fg-3 hover:text-fg">
          All releases
        </Link>
      }
    >
      <Timeline
        items={items}
        state={releases.isPending ? 'loading' : items.length === 0 ? 'empty' : 'ready'}
        stateTitle="No releases shipped yet"
        stateDetail="Mark a release as shipped and it appears here and on the chart."
      />
    </DashCard>
  );
}

/** Health alerts from the latest Roblox health read, or a quiet line when there are none. */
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

interface Step {
  title: string;
  body: string;
  done: boolean;
  optional?: boolean;
  action?: { label: string; href: string };
}

/** "Let's get your game connected": numbered steps, each ticked as it is done. */
function ConnectGame() {
  const { href } = useOrg();
  const { href: gameHref } = useExperience();
  const status = useSetupStatus();
  const { row } = status.analytics;
  const steps: Step[] = [
    {
      title: 'Link the Roblox universe',
      body: 'Tell ShipLua which Roblox experience this is, so it knows whose numbers to read.',
      done: status.universeLinked,
      action: { label: 'Open game settings', href: gameHref('settings') },
    },
    {
      title: 'Connect Roblox analytics',
      body:
        row && row.state !== 'connected' && row.state !== 'needs_universe'
          ? row.detail
          : 'Sign in with Roblox and allow analytics reading. The game owner, or a group admin for group games, approves it.',
      done: status.analytics.connected,
      action: { label: 'Connect this game', href: gameHref('integration') },
    },
    {
      title: 'Install the Studio plugin',
      body: 'Send scripts for code reviews straight from Studio, without exporting files.',
      done: status.studioConnected,
      optional: true,
      action: { label: 'Get the plugin', href: `${href('/settings')}?tab=studio` },
    },
    {
      title: 'Run a first code review',
      body: 'Checks data saves, session locks, leaks and remote spam in your scripts.',
      done: status.reviewed,
      optional: true,
      action: { label: 'Open Code reviews', href: gameHref('reviews') },
    },
  ];
  const next = steps.find((step) => !step.done);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <CardSpotlight
        radius={420}
        role="region"
        aria-labelledby="connect-game-title"
        className="isolate overflow-hidden rounded-xl border-0 p-6 shadow-panel sm:p-8 [&>*:not(:first-child)]:relative [&>*:not(:first-child)]:z-20"
      >
        <AppWaves className="h-56 opacity-70" />
        <h2 id="connect-game-title" className="text-lg font-semibold tracking-[-0.01em]">
          Let’s get your game connected
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-fg-2">
          A few steps and this page fills with your players, retention, revenue and game health,
          read from Roblox.
        </p>
        <ol className="mt-6 space-y-5 border-t border-line pt-6">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium',
                  step.done ? 'bg-ok/15 text-ok' : 'bg-surface-3 text-fg-2 hairline',
                )}
              >
                {step.done ? <Check aria-label="Done" className="size-3.5" /> : index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn('text-sm font-medium', step.done ? 'text-fg-3' : 'text-fg')}>
                  {step.title}
                  {step.optional ? (
                    <span className="ml-2 text-xs font-normal text-fg-3">Optional</span>
                  ) : null}
                </p>
                {step.done ? null : (
                  <>
                    <p className="mt-0.5 text-sm leading-6 text-fg-3">{step.body}</p>
                    {step.action && step === next ? (
                      <Button asChild variant="primary" size="sm" className="mt-3">
                        <Link href={step.action.href}>{step.action.label}</Link>
                      </Button>
                    ) : step.action ? (
                      <Link
                        href={step.action.href}
                        className="mt-1 inline-block text-xs text-fg-2 underline underline-offset-4 hover:text-fg"
                      >
                        {step.action.label}
                      </Link>
                    ) : null}
                  </>
                )}
              </div>
            </li>
          ))}
        </ol>
      </CardSpotlight>
      <aside className="space-y-4">
        <div className="relative overflow-hidden rounded-xl bg-bg-subtle shadow-panel">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_100%_0%,rgb(47_91_255/0.16),transparent_60%)]"
          />
          <ConnectPreview />
        </div>
        <section className="rounded-xl bg-surface p-4 hairline shadow-panel">
          <h2 className="text-sm font-medium">Integration</h2>
          <p
            role="status"
            className="mt-3 flex items-center gap-2.5 rounded-md bg-brand/[0.08] px-3 py-2 text-sm text-fg-2 ring-1 ring-brand/25"
          >
            <Loader2 aria-hidden className="size-4 shrink-0 animate-spin text-brand" />
            {row?.state === 'not_checked'
              ? 'Checking what Roblox lets ShipLua read…'
              : 'Waiting for Roblox analytics…'}
          </p>
          <Link
            href={gameHref('integration')}
            className="mt-3 inline-block text-xs text-fg-2 underline underline-offset-4 hover:text-fg"
          >
            See every data source
          </Link>
        </section>
      </aside>
    </div>
  );
}
