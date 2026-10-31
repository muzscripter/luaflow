'use client';

import type {
  ActivityItemDto,
  AttentionItemDto,
  CommandCenterDto,
  ProjectDto,
  TaskSummaryDto,
} from '@luaflow/contracts';
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  Loader2,
  MessageSquare,
  Plus,
  Radar,
  Rocket,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { RUN_STATUS_LABEL } from '@/components/ops/labels';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { PortfolioTable } from '@/components/app/portfolio-table';
import { useShellLayout } from '@/components/app/shell-layout';
import { computeDelta, DashCard, Kpi, KpiRow } from '@/components/dash';
import { BarChart } from '@/components/dash/charts/bar-chart';
import { formatShortDate } from '@/components/dash/charts/theme';
import { InsightsCard, type InsightItem } from '@/components/dash/insights-card';
import { HomeRealtime } from '@/components/app/home-realtime';
import { HomeSkeleton, QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { SamplePreview } from '@/components/app/sample-preview';
import { HomeCustomize } from '@/components/app/home-customize';
import { SetupChecklist } from '@/components/app/setup-checklist';
import { MarketTrendCard } from '@/components/market/trend-insights';
import { Signals } from '@/components/insights/signals';
import { EmptyState } from '@/components/states';
import { DraftList, useTaskDrafts } from '@/components/work/task-drafts';
import { Avatar, StatusIcon } from '@/components/work/icons';
import { NewReleaseDialog, ReleaseBar, TargetDate } from '@/components/work/release-parts';
import { NewTaskDialog } from '@/components/work/new-task-dialog';
import { DueDate, TaskNumber } from '@/components/work/task-parts';
import { isActiveRun, useAgentRuns } from '@/lib/agents';
import { cn } from '@/lib/cn';
import { displayTitle, useConversations } from '@/lib/conversations';
import { formatNumber, timeAgo } from '@/lib/format';
import { defaultHomeLayout, type HomeCardId } from '@/lib/home-layout';
import { useHomeLayout } from '@/lib/use-home-layout';
import { useMe, useProjects } from '@/lib/queries';
import { useFolded } from '@/lib/use-folded';
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  formatLongDay,
  taskPrefix,
  useCommandCenter,
  useTasks,
} from '@/lib/work';
import { SystemStatusStrip } from '@/components/app/system-status';
import { GetStartedCard } from '@/components/onboarding/get-started-card';

/** Cards that sit in the main column vs the right rail. Order within each column follows prefs. */
const MAIN_CARDS = new Set<HomeCardId>(['games', 'proposals', 'attention', 'signals', 'releases']);
const RAIL_CARDS = new Set<HomeCardId>([
  'myWork',
  'activity',
  'conversations',
  'runs',
  'workload',
  'market',
]);

export default function CommandCenterPage() {
  const { org } = useOrg();
  const center = useCommandCenter(org.id);
  const projects = useProjects(org.id);
  return (
    <QueryState query={center} loading={<HomeSkeleton />}>
      {(data) => <Briefing data={data} projects={projects.data ?? []} />}
    </QueryState>
  );
}

/** One sentence that answers "what needs me today", built only from the counts below it. */
function headline(data: CommandCenterDto): string {
  const critical = data.attention.filter((item) => item.level === 'critical').length;
  const total = data.attention.length;
  const release = data.releases.find((r) => r.targetDate);
  const parts: string[] = [];
  if (total === 0) parts.push('Nothing needs you right now.');
  else if (critical > 0)
    parts.push(`${total} ${total === 1 ? 'thing needs' : 'things need'} you, ${critical} urgent.`);
  else parts.push(`${total} ${total === 1 ? 'thing needs' : 'things need'} a look.`);
  if (release?.targetDate) {
    const days = Math.round(
      (Date.parse(`${release.targetDate}T00:00:00Z`) - Date.parse(`${data.today}T00:00:00Z`)) /
        86_400_000,
    );
    const when =
      days < 0
        ? 'is past its date'
        : days === 0
          ? 'is due today'
          : days === 1
            ? 'is due tomorrow'
            : `is due in ${days} days`;
    parts.push(`${release.name} ${when} at ${release.readiness.percent}%.`);
  }
  return parts.join(' ');
}

/** Up to three facts from the counts on this page, each with one link. Nothing invented. */
function insightItems(data: CommandCenterDto, href: (path?: string) => string): InsightItem[] {
  const items: InsightItem[] = [];
  const overdue = data.counts.overdue;
  if (overdue > 0) {
    items.push({
      id: 'overdue',
      icon: CalendarClock,
      text: `${formatNumber(overdue)} ${overdue === 1 ? 'task is' : 'tasks are'} overdue`,
      href: href('/tasks'),
      linkLabel: 'View',
    });
  }
  const release = data.releases.find((r) => r.targetDate);
  if (release) {
    items.push({
      id: `release:${release.id}`,
      icon: Rocket,
      text: `${release.name} is ${release.readiness.percent}% ready`,
      href: href(`/updates/${release.id}`),
      linkLabel: 'View',
    });
  }
  const critical = data.trends.criticalOpen.at(-1) ?? 0;
  if (critical > 0) {
    items.push({
      id: 'critical',
      icon: ShieldAlert,
      text: `${formatNumber(critical)} critical ${critical === 1 ? 'finding is' : 'findings are'} open`,
      href: href('/audits'),
      linkLabel: 'Explore',
    });
  }
  return items;
}

/** The last `values.length` days ending today, as YYYY-MM-DD. */
function daysEnding(today: string, count: number): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(end - (count - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}

function Briefing({ data, projects }: { data: CommandCenterDto; projects: ProjectDto[] }) {
  const { org, href } = useOrg();
  const me = useMe();
  const tasks = useTasks(org.id);
  const shell = useShellLayout();
  const { layout, update, isHidden } = useHomeLayout(org.id);
  const firstName = me.data?.user.displayName.split(' ')[0];
  const active = projects.filter((p) => p.status === 'ACTIVE');
  const empty = data.counts.open === 0 && data.releases.length === 0 && data.activity.length === 0;
  const show = (id: HomeCardId) => !isHidden(id);
  const ordered = (column: Set<HomeCardId>) =>
    layout.order.filter((id) => column.has(id) && show(id));

  const gamesCard =
    active.length > 0 && show('games') ? (
      <Section
        title="Games"
        action={<SectionLink href={href('/experiences')}>All experiences</SectionLink>}
        flush
      >
        <div className="hidden md:block">
          <PortfolioTable projects={active} />
        </div>
        <ul className="divide-y divide-line overflow-hidden rounded-lg bg-surface hairline md:hidden">
          {active.map((project) => (
            <li key={project.id}>
              <Link
                href={href(`/experiences/${project.id}`)}
                className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5 text-sm text-fg"
              >
                <span className="truncate">{project.name}</span>
                <ArrowRight className="size-3.5 shrink-0 text-fg-3" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    ) : null;

  const mainCards: Partial<Record<HomeCardId, ReactNode>> = {
    games: gamesCard,
    proposals: <Proposals />,
    attention: <Attention items={data.attention} />,
    signals: (
      <Signals
        title={(list) => (
          <Section
            title="Game signals"
            action={<SectionLink href={href('/analytics')}>Insights</SectionLink>}
          >
            {list}
          </Section>
        )}
      />
    ),
    releases: <Releases data={data} tasks={tasks.data ?? []} />,
  };

  const railCards: Partial<Record<HomeCardId, ReactNode>> = {
    myWork: <MyWork tasks={data.myTasks} />,
    activity: <ActivityFeed items={data.activity} />,
    conversations: <RecentConversations />,
    runs: <ActiveRuns />,
    workload: <Workload rows={data.workload} />,
    market: <MarketTrendCard />,
  };

  return (
    <>
      <PageHeader
        width="wide"
        title="Home"
        help={{
          title: 'Home',
          body: 'What needs you today: games, tasks, updates and anything waiting for approval. Customize which cards show and in what order.',
          href: '/docs/what-shiplua-does',
        }}
        description={
          empty
            ? 'Your studio workspace. Add a game, browse Market, or ask shipLua — real data only, nothing invented.'
            : headline(data)
        }
        meta={
          <span>
            {formatLongDay(data.today)}
            {firstName ? ` · Hi, ${firstName}` : ''}
          </span>
        }
        actions={
          <QuickActions
            customize={
              <HomeCustomize
                layout={layout}
                onChange={update}
                onReset={() => update(defaultHomeLayout())}
              />
            }
          />
        }
      />
      <PageBody width="wide" className="space-y-6">
        <SetupChecklist hasReleases={data.releases.length > 0} />
        <SystemStatusStrip />
        {active.length === 0 ? <GetStartedCard /> : null}
        {active.length === 0 ? <SamplePreview /> : null}
        {empty ? null : (
          <InsightsCard items={insightItems(data, href)} reportHref={href('/analytics')} />
        )}
        {empty ? (
          active.length === 0 ? null : (
            <EmptyState
              title="Nothing on the board yet"
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button asChild size="sm" variant="secondary">
                    <Link href={href('/market')}>
                      <Radar aria-hidden className="size-3.5" />
                      Browse Market
                    </Link>
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => shell.setAiOpen(true)}>
                    <Sparkles aria-hidden className="size-3.5" />
                    Ask shipLua
                  </Button>
                </div>
              }
            >
              Plan an update or add a task when you are ready. Your games are listed below.
            </EmptyState>
          )
        ) : show('kpis') ? (
          <KpiRow label="Work this week" minTileWidth="9rem">
            <Kpi
              label="Open tasks"
              family="engagement"
              value={formatNumber(data.counts.open)}
              href={href('/tasks')}
            />
            <Kpi
              label="In progress"
              family="engagement"
              value={formatNumber(data.counts.inProgress)}
              href={href('/tasks?view=board')}
            />
            <Kpi
              label="Overdue"
              family="stability"
              value={
                <span className={cn(data.counts.overdue > 0 && 'text-danger')}>
                  {formatNumber(data.counts.overdue)}
                </span>
              }
              href={href('/tasks')}
            />
            <Kpi
              label="Done in 7 days"
              family="retention"
              value={formatNumber(data.counts.doneLast7Days)}
              {...weekDelta(data.trends.done, 'higher')}
              {...(data.trends.done.some((v) => v > 0) ? { spark: data.trends.done } : {})}
              hint="Daily, last 28 days"
            />
            <Kpi
              label="Critical findings"
              family="stability"
              value={
                <span className={cn((data.trends.criticalOpen.at(-1) ?? 0) > 0 && 'text-danger')}>
                  {formatNumber(data.trends.criticalOpen.at(-1) ?? 0)}
                </span>
              }
              {...(data.trends.criticalOpen.some((v) => v > 0)
                ? { spark: data.trends.criticalOpen }
                : {})}
              {...pointDelta(data.trends.criticalOpen, 'lower')}
              hint="Open, last 28 days"
            />
          </KpiRow>
        ) : null}
        {empty ? null : (
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
            <DoneChart today={data.today} done={data.trends.done} />
            <HomeRealtime projects={active} />
          </div>
        )}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-6">
            {empty
              ? gamesCard
              : ordered(MAIN_CARDS).map((id) => <div key={id}>{mainCards[id]}</div>)}
          </div>
          <div className="min-w-0 space-y-6">
            {empty
              ? null
              : ordered(RAIL_CARDS).map((id) => {
                  const node = railCards[id];
                  if (!node) return null;
                  const desktopOnly = id === 'conversations' || id === 'runs' || id === 'workload';
                  return (
                    <div key={id} className={desktopOnly ? 'hidden md:block' : undefined}>
                      {node}
                    </div>
                  );
                })}
          </div>
        </div>
      </PageBody>
    </>
  );
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** Tasks finished per day over the last 28 days: grey bars, today and the hovered day in blue. */
function DoneChart({ today, done }: { today: string; done: readonly number[] }) {
  const { href } = useOrg();
  const days = daysEnding(today, done.length);
  const rows = days.map((date, i) => ({ date, done: done[i] ?? 0 }));
  return (
    <DashCard
      title="Tasks done per day"
      actions={
        <Link
          href={href('/tasks')}
          className="text-xs text-fg-2 underline underline-offset-4 hover:text-fg"
        >
          Explore
        </Link>
      }
    >
      {done.every((v) => v === 0) ? (
        <p className="text-[13px] text-fg-2">
          No tasks finished in the last 28 days ·{' '}
          <Link href={href('/tasks')} className="underline underline-offset-4">
            Open tasks
          </Link>
        </p>
      ) : (
        <>
          <BarChart
            data={rows}
            categoryKey="date"
            series={[{ key: 'done', label: 'Tasks done' }]}
            categoryFormat={formatShortDate}
            height={180}
            highlightLast
            label="Tasks done per day, last 28 days"
          />
          <p className="mt-2 text-2xs text-fg-3">Your tasks · last 28 days</p>
        </>
      )}
    </DashCard>
  );
}

/** Last 7 days against the 7 before, for a daily series; nothing when there is no base. */
function weekDelta(values: readonly number[], better: 'higher' | 'lower') {
  if (values.length < 14) return {};
  const value = computeDelta(sum(values.slice(-7)), sum(values.slice(-14, -7)));
  return value === null ? {} : { delta: { value, better, period: 'prior 7 days' } };
}

/** Latest value against 7 days earlier, for a count that is a level, not a flow. */
function pointDelta(values: readonly number[], better: 'higher' | 'lower') {
  if (values.length < 8) return {};
  const value = computeDelta(values.at(-1), values.at(-8));
  return value === null ? {} : { delta: { value, better, period: '7 days ago' } };
}

/** The things people start most, in the page header. */
function QuickActions({ customize }: { customize?: ReactNode }) {
  const { href, can } = useOrg();
  const router = useRouter();
  const shell = useShellLayout();
  return (
    <>
      {customize}
      {can('task.write') ? (
        <NewTaskDialog
          hotkey={false}
          trigger={
            <Button size="sm" variant="secondary">
              <Plus aria-hidden />
              New task
            </Button>
          }
        />
      ) : null}
      {can('release.manage') ? (
        <NewReleaseDialog
          onCreated={(id) => router.push(href(`/updates/${id}`))}
          trigger={
            <Button size="sm" variant="secondary">
              <Rocket aria-hidden />
              Plan an update
            </Button>
          }
        />
      ) : null}
      <Button size="sm" variant="secondary" onClick={() => shell.setAiOpen(true)}>
        <Sparkles aria-hidden />
        Ask shipLua
      </Button>
    </>
  );
}

const CONVERSATIONS_SHOWN = 4;

/** The member's latest conversations. Hidden until there is one. */
function RecentConversations() {
  const { org, href } = useOrg();
  const list = useConversations(org.id, '');
  const items = (list.data ?? []).slice(0, CONVERSATIONS_SHOWN);
  if (items.length === 0) return null;
  return (
    <Section
      title="Recent conversations"
      action={<SectionLink href={href('/ai')}>All</SectionLink>}
    >
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={href(`/ai?c=${item.id}`)}
              className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
            >
              {item.answering ? (
                <Loader2
                  aria-label="Answering"
                  className="size-3.5 shrink-0 animate-spin text-fg-3"
                />
              ) : (
                <MessageSquare aria-hidden className="size-3.5 shrink-0 text-fg-3" />
              )}
              <span className="min-w-0 flex-1 truncate text-sm text-fg">{displayTitle(item)}</span>
              <time dateTime={item.lastMessageAt} className="shrink-0 text-xs text-fg-3">
                {timeAgo(item.lastMessageAt)}
              </time>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Agent runs still working. Hidden when nothing is running. */
function ActiveRuns() {
  const { org, href } = useOrg();
  const runs = useAgentRuns(org.id);
  const active = (runs.data ?? []).filter((run) => isActiveRun(run.status) && !run.conversationId);
  if (active.length === 0) return null;
  return (
    <Section title="Running now">
      <ul className="divide-y divide-line">
        {active.slice(0, 4).map((run) => (
          <li key={run.id}>
            <Link
              href={href(`/operations?tab=runs&run=${run.id}`)}
              className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
            >
              <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-fg-3" />
              <span className="min-w-0 flex-1 truncate text-sm text-fg">
                {run.agent?.name ?? run.question ?? 'Question'}
              </span>
              <span className="shrink-0 text-xs text-fg-3">{RUN_STATUS_LABEL[run.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * A titled panel on the overview. The title folds it away, remembered on this browser, so each
 * person keeps only the sections they read. `flush` lets a table or list run edge to edge.
 */
function Section({
  title,
  action,
  flush,
  children,
}: {
  title: string;
  action?: ReactNode;
  flush?: boolean;
  children: ReactNode;
}) {
  const { org } = useOrg();
  const [folded, toggle] = useFolded(`lf:home-folded:${org.id}:${title}`);
  const heading = (
    <button
      type="button"
      aria-expanded={!folded}
      onClick={toggle}
      className="-mx-1 inline-flex items-center gap-1 rounded-sm px-1 text-[13px] font-medium text-fg hover:text-fg-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      <ChevronDown
        aria-hidden
        className={cn(
          'size-3.5 text-fg-3 transition-transform duration-200',
          folded && '-rotate-90',
        )}
      />
      {title}
    </button>
  );
  const body = folded ? null : children;
  if (flush) {
    return (
      <section className="space-y-2">
        <header className="flex items-baseline justify-between gap-4 px-0.5">
          <h2>{heading}</h2>
          {folded ? null : action}
        </header>
        {body}
      </section>
    );
  }
  return (
    <DashCard title={heading} actions={folded ? null : action} padding="none" collapsed={folded}>
      {body}
    </DashCard>
  );
}

function SectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-xs text-fg-3 hover:text-fg focus-visible:text-fg"
    >
      {children}
      <ArrowRight className="size-3" aria-hidden />
    </Link>
  );
}

/** Every Home list stops at five rows; the section link opens the rest. */
const ROWS = 5;

const PROPOSALS_SHOWN = 3;

/** Task proposals from agents and coding tools waiting for a person. Hidden when there are none. */
function Proposals() {
  const { org, href } = useOrg();
  const drafts = useTaskDrafts(org.id);
  const pending = (drafts.data ?? []).filter((draft) => draft.status === 'PENDING');
  if (pending.length === 0) return null;
  return (
    <Section
      title="Waiting for you"
      action={
        <SectionLink href={href('/operations?tab=approvals')}>
          {pending.length > PROPOSALS_SHOWN ? `All ${pending.length} proposals` : 'All proposals'}
        </SectionLink>
      }
    >
      <div className="p-3">
        <p className="mb-3 flex items-center gap-2 text-xs text-fg-3">
          <Sparkles className="size-3.5" aria-hidden />
          Proposed tasks. Nothing reaches the board until you accept it.
        </p>
        <DraftList items={pending.slice(0, PROPOSALS_SHOWN)} />
      </div>
    </Section>
  );
}

function targetHref(item: AttentionItemDto, href: (path?: string) => string): string {
  switch (item.target.type) {
    case 'task':
      return href(`/tasks?task=${item.target.number}`);
    case 'release':
      return href(`/updates/${item.target.releaseId}`);
    case 'finding':
      return href(`/experiences/${item.target.projectId}/reviews`);
    case 'event':
      return href(`/liveops/${item.target.eventId}`);
  }
}

const KIND_LABEL: Record<AttentionItemDto['kind'], string> = {
  overdue_task: 'Overdue',
  blocked_task: 'Blocked',
  release_at_risk: 'Update',
  critical_finding: 'Code review',
  unassigned_urgent: 'Unassigned',
  event_soon: 'LiveOps',
  event_review: 'LiveOps',
};

function Attention({ items }: { items: AttentionItemDto[] }) {
  const { href } = useOrg();
  // Attention items are not in the Inbox, so the overflow opens here rather than linking away.
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? items : items.slice(0, ROWS);
  return (
    <Section
      title="Needs attention"
      action={
        items.length > ROWS ? (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-xs text-fg-3 hover:text-fg focus-visible:text-fg"
          >
            {expanded ? 'Show fewer' : `Show all ${items.length}`}
          </button>
        ) : null
      }
    >
      {items.length === 0 ? (
        <p className="flex items-center gap-2 px-3 py-3 text-[13px] text-fg-2">
          <Check aria-hidden className="size-4 text-ok" />
          Nothing is overdue, blocked or at risk.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((item) => (
            <li key={`${item.kind}:${JSON.stringify(item.target)}`}>
              <Link
                href={targetHref(item, href)}
                className="flex items-start gap-3 px-3 py-2.5 outline-none hover:bg-surface-2 focus-visible:bg-surface-2"
              >
                <span
                  aria-hidden
                  className={cn(
                    'mt-1.5 size-2 shrink-0 rounded-full',
                    item.level === 'critical' ? 'bg-danger' : 'bg-status-warn',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-sm text-fg sm:line-clamp-1">
                    {item.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-fg-3">
                    <span className="sr-only">
                      {item.level === 'critical' ? 'Urgent. ' : 'Warning. '}
                    </span>
                    {item.detail}
                  </span>
                </span>
                <span className="mt-0.5 shrink-0 text-2xs text-fg-3">{KIND_LABEL[item.kind]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Releases({ data, tasks }: { data: CommandCenterDto; tasks: TaskSummaryDto[] }) {
  const { href } = useOrg();
  const router = useRouter();
  return (
    <Section
      title="Upcoming updates"
      action={<SectionLink href={href('/updates')}>All updates</SectionLink>}
    >
      {data.releases.length === 0 ? (
        <div className="flex flex-col items-start gap-3 px-3 py-3 text-[13px] text-fg-2 sm:flex-row sm:items-center sm:justify-between">
          No update is planned. Give the next update a date to track how ready it is.
          <NewReleaseDialog
            onCreated={(id) => router.push(href(`/updates/${id}`))}
            trigger={<Button size="sm">New update</Button>}
          />
        </div>
      ) : (
        <ul className="grid gap-3 p-3 sm:grid-cols-2">
          {data.releases.slice(0, ROWS).map((release) => {
            const r = release.readiness;
            return (
              <li key={release.id}>
                <Link
                  href={href(`/updates/${release.id}`)}
                  className="block h-full rounded-md bg-bg p-3 hairline hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  <span className="block text-xs text-fg-3">
                    <TargetDate release={release} />
                  </span>
                  <span className="mt-1 flex items-baseline justify-between gap-4">
                    <span className="truncate text-base font-semibold tracking-tight text-fg">
                      {release.name}
                    </span>
                    <span className="text-2xl font-semibold tracking-[-0.03em] text-fg tabular-nums">
                      {r.percent}%
                    </span>
                  </span>
                  <ReleaseBar
                    tasks={tasks.filter((task) => task.releaseId === release.id)}
                    className="mt-3"
                  />
                  <p className="mt-2 text-xs text-fg-3 tabular-nums">
                    {r.total === 0
                      ? 'No tasks yet'
                      : `${r.open} open${r.blocked ? `, ${r.blocked} blocked` : ''}${r.unassigned ? `, ${r.unassigned} unassigned` : ''}`}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function activityText(item: ActivityItemDto): string {
  const data = item.data ?? {};
  switch (item.kind) {
    case 'created':
      return data.from === 'finding' ? 'made a task from a code review finding' : 'created';
    case 'status':
      return `moved to ${STATUS_LABEL[data.to as keyof typeof STATUS_LABEL] ?? 'a new status'}`;
    case 'priority':
      return `set ${PRIORITY_LABEL[data.to as keyof typeof PRIORITY_LABEL]?.toLowerCase() ?? 'a'} priority on`;
    case 'assignee':
      return data.to ? 'assigned' : 'unassigned';
    case 'commented':
      return 'commented on';
    case 'due_date':
      return data.to ? 'set a due date on' : 'cleared the due date on';
    case 'release':
      return data.to ? 'added to an update' : 'removed from its update';
    case 'dependency_added':
      return 'linked a dependency on';
    case 'dependency_removed':
      return 'removed a dependency on';
    default:
      return 'updated';
  }
}

type ActivityGroup = { key: string; verb: string; items: ActivityItemDto[] };

/** Folds back-to-back events of the same kind by the same person into one row. */
function groupActivity(items: ActivityItemDto[]): ActivityGroup[] {
  const groups: ActivityGroup[] = [];
  for (const item of items) {
    const verb = activityText(item);
    const actor = item.actor.userId ?? item.actor.type;
    const last = groups.at(-1);
    if (last && last.key === `${actor}:${verb}`) last.items.push(item);
    else groups.push({ key: `${actor}:${verb}`, verb, items: [item] });
  }
  return groups;
}

const ACTIVITY_ROWS = 5;

function ActivityFeed({ items }: { items: ActivityItemDto[] }) {
  const { org, href } = useOrg();
  const groups = groupActivity(items).slice(0, ACTIVITY_ROWS);
  const prefix = taskPrefix(org.slug);
  return (
    <Section
      title="Team activity"
      action={<SectionLink href={href('/activity')}>All activity</SectionLink>}
    >
      {groups.length === 0 ? (
        <p className="px-3 py-3 text-[13px] text-fg-3">Task changes and comments show up here.</p>
      ) : (
        <ol className="divide-y divide-line">
          {groups.map((group) => {
            const [first] = group.items;
            if (!first) return null;
            const many = group.items.length > 1;
            const shown = group.items.slice(0, 3);
            const rest = group.items.length - shown.length;
            return (
              <li key={first.id} className="flex items-start gap-3 px-3 py-2.5 text-[13px]">
                <Avatar name={first.actor.displayName} className="mt-0.5" />
                <p className="min-w-0 flex-1 text-fg-3">
                  <span className="text-fg-2">{first.actor.displayName ?? 'shipLua'}</span>{' '}
                  {many ? `${group.verb} ${group.items.length} tasks: ` : `${group.verb} `}
                  {shown.map((item, index) => (
                    <span key={item.id}>
                      {index > 0 ? ', ' : null}
                      <Link
                        href={href(`/tasks?task=${item.task.number}`)}
                        className="text-fg hover:underline"
                      >
                        {many ? (
                          <span className="font-mono text-xs">
                            {prefix}-{item.task.number}
                          </span>
                        ) : (
                          <>
                            <span className="font-mono text-xs text-fg-3">
                              {prefix}-{item.task.number}
                            </span>{' '}
                            {item.task.title}
                          </>
                        )}
                      </Link>
                    </span>
                  ))}
                  {rest > 0 ? ` and ${rest} more` : null}
                </p>
                <time dateTime={first.createdAt} className="shrink-0 text-xs text-fg-3">
                  {timeAgo(first.createdAt)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}

function MyWork({ tasks }: { tasks: TaskSummaryDto[] }) {
  const { href } = useOrg();
  return (
    <Section
      title="My work"
      action={<SectionLink href={href('/tasks?assignee=me')}>All</SectionLink>}
    >
      {tasks.length === 0 ? (
        <p className="px-3 py-3 text-[13px] text-fg-3">Nothing assigned to you.</p>
      ) : (
        <ul className="divide-y divide-line">
          {tasks.slice(0, ROWS).map((task) => (
            <li key={task.id}>
              <Link
                href={href(`/tasks?task=${task.number}`)}
                className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
              >
                <StatusIcon status={task.status} title />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-fg">{task.title}</span>
                  <TaskNumber number={task.number} />
                </span>
                <DueDate date={task.dueDate} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Workload({ rows }: { rows: CommandCenterDto['workload'] }) {
  const { href } = useOrg();
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((row) => row.open), 1);
  return (
    <Section title="Team workload">
      <div className="space-y-3 p-3">
        {rows.slice(0, ROWS).map((row) => (
          <Link
            key={row.userId}
            href={href(`/tasks?assignee=${row.userId}`)}
            className="block rounded-sm hover:opacity-90"
          >
            <div className="flex items-center gap-2 text-sm">
              <Avatar name={row.displayName} />
              <span className="min-w-0 flex-1 truncate text-fg-2">{row.displayName}</span>
              <span className="text-xs text-fg-3 tabular-nums">
                {row.open} open
                {row.overdue ? <span className="text-danger">, {row.overdue} overdue</span> : null}
              </span>
            </div>
            <div className="mt-1.5 flex h-1 gap-[2px] pl-7" aria-hidden>
              <span
                className="rounded-[1px] bg-accent/70"
                style={{ width: `${(row.inProgress / max) * 100}%` }}
              />
              <span
                className="rounded-[1px] bg-surface-3"
                style={{ width: `${((row.open - row.inProgress) / max) * 100}%` }}
              />
            </div>
          </Link>
        ))}
      </div>
    </Section>
  );
}
