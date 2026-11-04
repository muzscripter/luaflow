'use client';

import type { CommandCenterDto, ProjectDto } from '@luaflow/contracts';
import { CalendarClock, Inbox, Plus, Radar, Rocket, ShieldAlert, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { useShellLayout } from '@/components/app/shell-layout';
import { InsightsCard, type InsightItem } from '@/components/dash/insights-card';
import { MoreFold } from '@/components/dash/more-fold';
import { HomeRealtime } from '@/components/app/home-realtime';
import { HomeSkeleton, QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { SamplePreview } from '@/components/app/sample-preview';
import { HomeCustomize } from '@/components/app/home-customize';
import { SetupChecklist } from '@/components/app/setup-checklist';
import { useLiveStats } from '@/components/app/game-cards';
import {
  ActiveRuns,
  RecentConversations,
  UpcomingRuns,
  Watchers,
  activeAgentRuns,
} from '@/components/home/agent-cards';
import {
  Changes,
  GamesCard,
  MonetizationCard,
  ReviewsCard,
  Vitals,
  useGameVitals,
} from '@/components/home/game-numbers';
import { MorningBrief } from '@/components/home/morning-brief';
import { HomePins } from '@/components/home/home-pins';
import { QuestionSection } from '@/components/home/question-section';
import { WhatsNewCard } from '@/components/home/whats-new-card';
import {
  ActivityFeed,
  Attention,
  DoneChart,
  MyWork,
  Proposals,
  Releases,
  WorkKpis,
  Workload,
} from '@/components/home/work-cards';
import { MarketTrendCard } from '@/components/market/trend-insights';
import { Signals } from '@/components/insights/signals';
import { CardNote, Section, SectionLink } from '@/components/home/section';
import { EmptyState } from '@/components/states';
import { useTaskDrafts } from '@/components/work/task-drafts';
import { NewReleaseDialog } from '@/components/work/release-parts';
import { NewTaskDialog } from '@/components/work/new-task-dialog';
import { useAgentRuns } from '@/lib/agents';
import {
  cardFromHash,
  cardsForQuestion,
  defaultHomeLayout,
  homeCardQuestion,
  type HomeCardId,
} from '@/lib/home-layout';
import {
  HOME_QUESTIONS,
  changedAnswer,
  focusAnswer,
  howAnswer,
  monitoredAnswer,
  queueAnswer,
  totalPlaying,
  trendCounts,
  whyAnswer,
  NO_GAME_CHANGES,
  type HomeAnswer,
  type HomeQuestionId,
} from '@/lib/home-questions';
import { useSignals } from '@/lib/insights';
import { useScheduled } from '@/lib/library';
import { useHomeLayout } from '@/lib/use-home-layout';
import { useMe, useProjects, useRecentRuns } from '@/lib/queries';
import { formatLongDay, useCommandCenter, useTasks } from '@/lib/work';
import { SystemStatusStrip } from '@/components/app/system-status';
import { GetStartedCard } from '@/components/onboarding/get-started-card';
import { formatNumber } from '@/lib/format';

const LOAD_FAILED: HomeAnswer = {
  tone: 'neutral',
  text: 'This could not be loaded. Refresh to try again.',
};

/** Cards that only fit a wide screen; on a phone their page is one tap away. */
const DESKTOP_ONLY = new Set<HomeCardId>(['conversations', 'runs', 'workload']);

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

/** The card a link such as /app/studio#reviews points at, following later hash changes too. */
function useLinkedCard(): HomeCardId | null {
  const [card, setCard] = useState<HomeCardId | null>(null);
  useEffect(() => {
    const read = () => setCard(cardFromHash(window.location.hash));
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return card;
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
      href: `${href()}#reviews`,
      linkLabel: 'Explore',
    });
  }
  return items;
}

function Briefing({ data, projects }: { data: CommandCenterDto; projects: ProjectDto[] }) {
  const { org, href, can } = useOrg();
  const me = useMe();
  const tasks = useTasks(org.id);
  const { layout, update } = useHomeLayout(org.id);
  const linked = useLinkedCard();

  const canAnalytics = can('analytics.read');
  const active = projects.filter((p) => p.status === 'ACTIVE');
  const live = useLiveStats(org.id);
  const vitals = useGameVitals(org.id, active, canAnalytics);
  const signals = useSignals(org.id, canAnalytics);
  const scheduled = useScheduled(org.id);
  const runs = useAgentRuns(org.id);
  const drafts = useTaskDrafts(org.id);
  const reviews = useRecentRuns(org.id);

  const firstName = me.data?.user.displayName.split(' ')[0];
  const empty = data.counts.open === 0 && data.releases.length === 0 && data.activity.length === 0;
  const linkedGames = active.filter((p) => p.robloxUniverseId);
  const liveItems = live.data?.items ?? [];
  const playing = totalPlaying(liveItems.map((item) => item.playing));
  const running = activeAgentRuns(runs.data);
  const pending = drafts.data?.filter((draft) => draft.status === 'PENDING');
  const signalBriefs = signals.data?.map((s) => ({ level: s.level, release: s.release.name }));
  const scheduledItems = scheduled.data?.items;

  const answers: Record<HomeQuestionId, HomeAnswer> = {
    how: howAnswer({
      games: active.length,
      linked: linkedGames.length,
      playing,
      checking: vitals.pending,
      ...trendCounts(vitals.items.flatMap((game) => game.metrics)),
    }),
    changed:
      active.length === 0
        ? NO_GAME_CHANGES
        : canAnalytics
          ? changedAnswer(signalBriefs)
          : { tone: 'neutral', text: 'Your role cannot read game numbers.' },
    why:
      active.length === 0
        ? NO_GAME_CHANGES
        : whyAnswer({
            signals: canAnalytics ? signalBriefs : [],
            criticalFindings: data.trends.criticalOpen.at(-1) ?? 0,
          }),
    focus: focusAnswer({ ...data, empty }),
    monitored: scheduled.isError
      ? LOAD_FAILED
      : monitoredAnswer({
          scheduled: scheduledItems,
          games: active.length,
          reviewed: active.filter((p) => p.lastAudit?.finishedAt).length,
        }),
    queue: drafts.isError
      ? LOAD_FAILED
      : queueAnswer({
          awaiting: pending?.length,
          running: running.length,
          scheduled: scheduledItems,
        }),
  };

  const cards: Record<HomeCardId, ReactNode> = {
    vitals: canAnalytics && linkedGames.length > 0 ? <Vitals items={vitals.items} /> : null,
    realtime: active.length > 0 ? <HomeRealtime projects={active} /> : null,
    games: <GamesCard projects={active} />,
    monetization: <MonetizationCard projects={active} />,
    changes: canAnalytics ? <Changes signals={signals.data ?? []} /> : null,
    activity: <ActivityFeed items={data.activity} />,
    market: <MarketTrendCard />,
    signals: !canAnalytics ? null : !signals.data?.length ? (
      <Section title="What lines up">
        <CardNote>
          No number moved after an update, so there is nothing to line up. Ask shipLua about any
          number you want explained.
        </CardNote>
      </Section>
    ) : (
      <Signals
        title={(list) => (
          <Section
            title="What lines up"
            action={<SectionLink href={href('/analytics')}>Insights</SectionLink>}
          >
            <p className="px-3 pt-2.5 text-xs text-fg-3">
              Each number moved in the week after an update. That is timing, not proof: ask shipLua,
              or make a task to check it.
            </p>
            {list}
          </Section>
        )}
      />
    ),
    conversations: <RecentConversations />,
    attention: <Attention items={data.attention} />,
    kpis: empty ? <BoardEmpty /> : <WorkKpis data={data} />,
    done: empty ? null : <DoneChart today={data.today} done={data.trends.done} />,
    myWork: <MyWork tasks={data.myTasks} />,
    releases: <Releases data={data} tasks={tasks.data ?? []} />,
    workload: <Workload rows={data.workload} />,
    watchers: <Watchers scheduled={scheduledItems ?? []} projects={active} />,
    reviews: <ReviewsCard query={reviews} projects={projects} />,
    proposals: <Proposals />,
    runs: <ActiveRuns runs={running} />,
    upcoming: <UpcomingRuns scheduled={scheduledItems ?? []} />,
  };

  const actions: Partial<Record<HomeQuestionId, ReactNode>> = {
    how: active.length > 0 ? <SectionLink href={href('/analytics')}>Insights</SectionLink> : null,
    queue: (
      <Link
        href={href('/inbox')}
        className="inline-flex min-h-8 items-center gap-1.5 text-xs text-fg-2 hover:text-fg"
      >
        <Inbox aria-hidden className="size-3.5" />
        Approvals
        {pending && pending.length > 0 ? (
          <span className="rounded-sm bg-surface-3 px-1 text-2xs text-fg tabular-nums">
            {formatNumber(pending.length)}
          </span>
        ) : null}
      </Link>
    ),
  };

  const linkedQuestion = linked ? homeCardQuestion(linked) : null;
  // One question answered up front; the rest wait behind "More questions" (at most 3 cards
  // above the fold: the brief, setup, and this answer).
  const questions = HOME_QUESTIONS.map((question) => {
    const ids = cardsForQuestion(layout, question.id);
    // A link to one card shows it even when the member hid it.
    if (linked && linkedQuestion === question.id && !ids.includes(linked)) {
      ids.push(linked);
    }
    const shown = ids.filter((id) => cards[id] !== null);
    return (
      <QuestionSection
        key={question.id}
        id={question.id}
        title={question.title}
        answer={answers[question.id]}
        action={actions[question.id]}
        forceOpen={linkedQuestion === question.id}
        hasDetails={shown.length > 0}
      >
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          {shown.map((id) => (
            <div
              key={id}
              id={id}
              className={
                DESKTOP_ONLY.has(id) && id !== linked
                  ? 'hidden scroll-mt-20 md:block'
                  : WIDE.has(id)
                    ? 'scroll-mt-20 xl:col-span-2'
                    : 'scroll-mt-20'
              }
            >
              {cards[id]}
            </div>
          ))}
        </div>
      </QuestionSection>
    );
  });

  return (
    <>
      <PageHeader
        width="wide"
        title="Home"
        help={{
          title: 'Home',
          body: 'Plain questions about your studio, each answered in one line from your own data. The first is always shown; More questions opens the rest. Show more opens the cards behind an answer. Customize which cards show and in what order.',
          href: '/docs/what-shiplua-does',
        }}
        description={
          empty
            ? 'Your studio workspace. Add a game, browse Market, or ask shipLua — real data only, nothing invented.'
            : answers.focus.text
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
        {active.length > 0 ? (
          <MorningBrief
            projects={active}
            overviews={canAnalytics ? vitals.items : []}
            signals={canAnalytics ? (signals.data ?? []) : []}
            loading={vitals.pending || (canAnalytics && signals.isPending)}
          />
        ) : null}
        <HomePins projects={active} />
        <SetupChecklist
          hasReleases={data.releases.length > 0}
          whenHidden={active.length === 0 ? <GetStartedCard /> : null}
        />
        <SystemStatusStrip />

        {active.length === 0 ? <SamplePreview /> : null}
        {questions[0]}
        <MoreFold
          foldKey={`lf:home-more-questions:${org.id}`}
          label="More questions"
          hint={HOME_QUESTIONS.slice(1)
            .map((question) => question.title)
            .join(' · ')}
          forceOpen={linkedQuestion !== null && linkedQuestion !== HOME_QUESTIONS[0].id}
        >
          <div className="space-y-3">
            {empty ? null : (
              <InsightsCard items={insightItems(data, href)} reportHref={href('/analytics')} />
            )}
            {questions.slice(1)}
          </div>
        </MoreFold>
        <WhatsNewCard />
      </PageBody>
    </>
  );
}

function BoardEmpty() {
  const { href } = useOrg();
  const shell = useShellLayout();
  return (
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
      Plan an update or add a task when you are ready.
    </EmptyState>
  );
}

/** Cards that need the full width: tables and the work numbers row. */
const WIDE = new Set<HomeCardId>(['games', 'monetization', 'kpis', 'vitals', 'done']);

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
