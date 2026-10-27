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
  Check,
  Loader2,
  MessageSquare,
  Plus,
  Rocket,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ModelSelector } from '@/components/ai/model-selector';
import { PromptInput } from '@/components/ai/prompt-input';
import { SuggestionCard } from '@/components/ai/suggestion';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Glow } from '@/components/glossy/glow';
import { RUN_STATUS_LABEL } from '@/components/ops/labels';
import { useStarters } from '@/components/ops/conversations';
import { PageBody } from '@/components/app/page-header';
import { PageSkeleton, QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { Sparkline } from '@/components/ui/sparkline';
import { GameCards } from '@/components/app/game-cards';
import { Signals } from '@/components/insights/signals';
import { DraftList, useTaskDrafts } from '@/components/work/task-drafts';
import { Avatar, StatusIcon } from '@/components/work/icons';
import { NewReleaseDialog, ReleaseBar, TargetDate } from '@/components/work/release-parts';
import { NewTaskDialog } from '@/components/work/new-task-dialog';
import { DueDate, TaskNumber } from '@/components/work/task-parts';
import { useActiveProject } from '@/lib/active-project';
import { isActiveRun, useAgentRuns } from '@/lib/agents';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  displayTitle,
  useAiModels,
  useConversationMutations,
  useConversations,
} from '@/lib/conversations';
import { formatNumber, timeAgo } from '@/lib/format';
import { useMe, useProjects } from '@/lib/queries';
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  formatLongDay,
  taskPrefix,
  useCommandCenter,
  useTasks,
} from '@/lib/work';

export default function CommandCenterPage() {
  const { org } = useOrg();
  const center = useCommandCenter(org.id);
  const projects = useProjects(org.id);
  return (
    <QueryState query={center} loading={<PageSkeleton />}>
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

function Briefing({ data, projects }: { data: CommandCenterDto; projects: ProjectDto[] }) {
  const { org, href } = useOrg();
  const me = useMe();
  const tasks = useTasks(org.id);
  const firstName = me.data?.user.displayName.split(' ')[0];
  const active = projects.filter((p) => p.status === 'ACTIVE');
  const empty = data.counts.open === 0 && data.releases.length === 0 && data.activity.length === 0;

  return (
    <>
      <header className="relative isolate overflow-hidden">
        <Glow placement="top" intensity={0.35} className="-z-10" />
        <div className="mx-auto max-w-3xl px-4 pt-10 pb-8 sm:px-6 lg:pt-16 lg:pb-10">
          <p className="text-sm text-fg-3">
            {formatLongDay(data.today)}
            {firstName ? `, ${firstName}` : ''}
          </p>
          <h1 className="mt-2 text-2xl leading-tight font-semibold tracking-[-0.03em] text-balance sm:text-[32px]">
            {empty ? `${org.name} is set up. What are you building?` : headline(data)}
          </h1>
          <HomeComposer />
        </div>
      </header>
      <PageBody className="space-y-10 pt-2 lg:space-y-12 lg:pt-2">
        {empty ? (
          <FirstSteps hasExperiences={active.length > 0} />
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line hairline sm:grid-cols-3 lg:grid-cols-6">
              <Count label="Open tasks" value={data.counts.open} />
              <Count label="In progress" value={data.counts.inProgress} />
              <Count
                label="Overdue"
                value={data.counts.overdue}
                tone={data.counts.overdue > 0 ? 'danger' : undefined}
              />
              <Count label="Due this week" value={data.counts.dueThisWeek} />
              <Count
                label="Done in 7 days"
                value={data.counts.doneLast7Days}
                trend={data.trends.done}
                trendLabel="done per day, last 28 days"
              />
              <Count
                label="Critical findings"
                value={data.trends.criticalOpen.at(-1) ?? 0}
                tone={(data.trends.criticalOpen.at(-1) ?? 0) > 0 ? 'danger' : undefined}
                trend={data.trends.criticalOpen}
                trendLabel="open at the end of each day, last 28 days"
              />
            </dl>
            <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-12">
              <div className="min-w-0 space-y-10 lg:space-y-12">
                <Proposals />
                <Attention items={data.attention} />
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
                <Releases data={data} tasks={tasks.data ?? []} />
                <ActivityFeed items={data.activity} />
              </div>
              <div className="min-w-0 space-y-10">
                <MyWork tasks={data.myTasks} />
                <RecentConversations />
                <ActiveRuns />
                <Workload rows={data.workload} />
              </div>
            </div>
          </>
        )}
        {active.length > 0 ? (
          <Section
            title="Your games"
            action={<SectionLink href={href('/experiences')}>All experiences</SectionLink>}
          >
            <GameCards projects={active} limit={6} />
          </Section>
        ) : null}
      </PageBody>
    </>
  );
}

/**
 * The home page's main action: ask ShipLua. It starts a conversation about the experience
 * picked in the sidebar and opens it in the AI workspace.
 */
function HomeComposer() {
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const { start } = useConversationMutations(org.id, csrfToken);
  const { project } = useActiveProject(org.id);
  const models = useAiModels(org.id);
  const [model, setModel] = useState<string | null>(null);
  const starters = useStarters();
  if (!can('agent.run.create') || models.data?.provider === 'off') return null;
  const send = (text: string, extra?: { releaseId?: string; eventId?: string }) =>
    start.mutate(
      {
        text,
        ...(project ? { projectId: project.id } : {}),
        ...(extra?.releaseId ? { releaseId: extra.releaseId } : {}),
        ...(extra?.eventId ? { eventId: extra.eventId } : {}),
        ...(model ? { model } : {}),
      },
      { onSuccess: ({ conversation }) => router.push(href(`/ai?c=${conversation.id}`)) },
    );
  return (
    <div className="mt-6 space-y-3">
      <PromptInput
        lit
        id="home-composer"
        rows={3}
        busy={start.isPending}
        placeholder="What should we work on next?"
        className="bg-surface/80 shadow-[0_24px_64px_-32px_rgb(47_91_255/0.5)] backdrop-blur"
        onSend={(text) => send(text)}
        header={
          <>
            <span className="text-fg-4">About</span>
            <Link
              href={project ? href(`/experiences/${project.id}`) : href('/experiences')}
              className="max-w-56 truncate rounded-sm px-1 text-fg-2 hover:bg-surface-2 hover:text-fg"
              title="Pick another experience in the sidebar"
            >
              {project ? `${org.name} / ${project.name}` : `${org.name}, all experiences`}
            </Link>
          </>
        }
        footer={
          <ModelSelector
            models={models.data?.models ?? []}
            value={model}
            onChange={setModel}
            disabled={start.isPending}
          />
        }
      />
      <FormError
        message={
          start.error
            ? start.error instanceof ApiError
              ? start.error.body.message
              : 'That did not work. Try again.'
            : null
        }
      />
      {starters.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {starters.map(({ icon, text, prompt, context, reason }) => (
            <SuggestionCard
              key={text}
              icon={icon}
              title={text}
              reason={reason}
              disabled={start.isPending}
              onClick={() =>
                send(prompt ?? text, {
                  ...(context?.releaseId ? { releaseId: context.releaseId } : {}),
                  ...(context?.eventId ? { eventId: context.eventId } : {}),
                })
              }
            />
          ))}
        </div>
      ) : null}
      <QuickActions />
    </div>
  );
}

/** Do it by hand: the three things people start most, beside the AI composer. */
function QuickActions() {
  const { href, can } = useOrg();
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-1 pt-1 text-xs">
      {can('task.write') ? (
        <NewTaskDialog
          hotkey={false}
          trigger={
            <Button size="sm" variant="ghost">
              <Plus aria-hidden />
              New task
            </Button>
          }
        />
      ) : null}
      {can('release.manage') ? (
        <NewReleaseDialog
          onCreated={(id) => router.push(href(`/releases/${id}`))}
          trigger={
            <Button size="sm" variant="ghost">
              <Rocket aria-hidden />
              Plan a release
            </Button>
          }
        />
      ) : null}
      <Button asChild size="sm" variant="ghost">
        <Link href={href('/ai')}>
          <MessageSquare aria-hidden />
          AI workspace
        </Link>
      </Button>
    </div>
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
      <ul className="border-t border-line">
        {items.map((item) => (
          <li key={item.id} className="border-b border-line">
            <Link
              href={href(`/ai?c=${item.id}`)}
              className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-2.5 hover:bg-surface"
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
      <ul className="border-t border-line">
        {active.slice(0, 4).map((run) => (
          <li key={run.id} className="border-b border-line">
            <Link
              href={href(`/operations?tab=runs&run=${run.id}`)}
              className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-2.5 hover:bg-surface"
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

/** A titled block on the briefing: a heading on a rule, no box, so the page reads as one sheet. */
function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <header className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-[15px] font-semibold tracking-tight text-fg">{title}</h2>
        {action}
      </header>
      {children}
    </section>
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

function Count({
  label,
  value,
  tone,
  trend,
  trendLabel,
}: {
  label: string;
  value: number;
  tone?: 'danger' | undefined;
  /** Daily values, oldest first; drawn as a small line under the number. */
  trend?: number[];
  trendLabel?: string;
}) {
  return (
    <div className="bg-bg px-4 py-3.5">
      <dt className="text-xs text-fg-3">{label}</dt>
      <dd
        className={cn(
          'mt-1 text-[28px] leading-none font-semibold tracking-[-0.03em] tabular-nums',
          tone === 'danger' && 'text-danger',
        )}
      >
        {formatNumber(value)}
      </dd>
      {trend && trend.some((v) => v > 0) ? (
        <dd className="mt-2" title={trendLabel}>
          <Sparkline values={trend} />
          {trendLabel ? <span className="sr-only">{trendLabel}</span> : null}
        </dd>
      ) : null}
    </div>
  );
}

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
      <p className="mb-3 flex items-center gap-2 text-xs text-fg-3">
        <Sparkles className="size-3.5" aria-hidden />
        Proposed tasks. Nothing reaches the board until you accept it.
      </p>
      <DraftList items={pending.slice(0, PROPOSALS_SHOWN)} />
    </Section>
  );
}

function targetHref(item: AttentionItemDto, href: (path?: string) => string): string {
  switch (item.target.type) {
    case 'task':
      return href(`/tasks?task=${item.target.number}`);
    case 'release':
      return href(`/releases/${item.target.releaseId}`);
    case 'finding':
      return href(`/experiences/${item.target.projectId}?tab=findings`);
    case 'event':
      return href(`/liveops/${item.target.eventId}`);
  }
}

const KIND_LABEL: Record<AttentionItemDto['kind'], string> = {
  overdue_task: 'Overdue',
  blocked_task: 'Blocked',
  release_at_risk: 'Release',
  critical_finding: 'Code review',
  unassigned_urgent: 'Unassigned',
  event_soon: 'LiveOps',
  event_review: 'LiveOps',
};

function Attention({ items }: { items: AttentionItemDto[] }) {
  const { href } = useOrg();
  return (
    <Section title="Needs attention">
      {items.length === 0 ? (
        <p className="flex items-center gap-2 border-t border-line py-4 text-sm text-fg-2">
          <Check aria-hidden className="size-4 text-ok" />
          Nothing is overdue, blocked or at risk.
        </p>
      ) : (
        <ul className="border-t border-line">
          {items.map((item) => (
            <li
              key={`${item.kind}:${JSON.stringify(item.target)}`}
              className="border-b border-line"
            >
              <Link
                href={targetHref(item, href)}
                className="-mx-2 flex items-start gap-3 rounded-md px-2 py-3 outline-none hover:bg-surface focus-visible:bg-surface"
              >
                <span
                  aria-hidden
                  className={cn(
                    'mt-1.5 size-2 shrink-0 rounded-full',
                    item.level === 'critical' ? 'bg-danger' : 'bg-warn',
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
      title="Upcoming releases"
      action={<SectionLink href={href('/releases')}>All releases</SectionLink>}
    >
      {data.releases.length === 0 ? (
        <div className="flex flex-col items-start gap-3 border-t border-line py-4 text-sm text-fg-2 sm:flex-row sm:items-center sm:justify-between">
          No release is planned. Give the next update a date to track how ready it is.
          <NewReleaseDialog
            onCreated={(id) => router.push(href(`/releases/${id}`))}
            trigger={<Button size="sm">New release</Button>}
          />
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {data.releases.map((release) => {
            const r = release.readiness;
            return (
              <li key={release.id}>
                <Link
                  href={href(`/releases/${release.id}`)}
                  className="block h-full rounded-lg bg-surface p-4 hairline hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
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
      return data.to ? 'added to a release' : 'removed from its release';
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

const ACTIVITY_ROWS = 6;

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
        <p className="border-t border-line py-4 text-sm text-fg-3">
          Task changes and comments show up here.
        </p>
      ) : (
        <ol className="border-t border-line">
          {groups.map((group) => {
            const [first] = group.items;
            if (!first) return null;
            const many = group.items.length > 1;
            const shown = group.items.slice(0, 3);
            const rest = group.items.length - shown.length;
            return (
              <li
                key={first.id}
                className="flex items-start gap-3 border-b border-line py-2.5 text-sm"
              >
                <Avatar name={first.actor.displayName} className="mt-0.5" />
                <p className="min-w-0 flex-1 text-fg-3">
                  <span className="text-fg-2">{first.actor.displayName ?? 'ShipLua'}</span>{' '}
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
        <p className="border-t border-line py-4 text-sm text-fg-3">Nothing assigned to you.</p>
      ) : (
        <ul className="border-t border-line">
          {tasks.map((task) => (
            <li key={task.id} className="border-b border-line">
              <Link
                href={href(`/tasks?task=${task.number}`)}
                className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-2.5 hover:bg-surface"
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
      <div className="space-y-3 border-t border-line pt-3">
        {rows.map((row) => (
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

function FirstSteps({ hasExperiences }: { hasExperiences: boolean }) {
  const { href, can } = useOrg();
  const router = useRouter();
  const steps = [
    {
      title: 'Add your game',
      body: 'Link the Roblox experience you run so code reviews, health and tasks know which game they belong to.',
      done: hasExperiences,
      action: (
        <Button asChild size="sm" variant={hasExperiences ? 'ghost' : 'primary'}>
          <Link href={href('/experiences')}>
            {hasExperiences ? 'View experiences' : 'Add an experience'}
          </Link>
        </Button>
      ),
    },
    {
      title: 'Plan the next update',
      body: 'Give it a name and a target date. ShipLua tracks how ready it is as tasks move.',
      done: false,
      action: can('release.manage') ? (
        <NewReleaseDialog
          onCreated={(id) => router.push(href(`/releases/${id}`))}
          trigger={<Button size="sm">New release</Button>}
        />
      ) : null,
    },
    {
      title: 'Write down the work',
      body: 'Add tasks with owners and due dates, or turn code review findings into tasks from an review report.',
      done: false,
      action: <NewTaskDialog hotkey={false} trigger={<Button size="sm">New task</Button>} />,
    },
    {
      title: 'Ask ShipLua for a plan',
      body: 'Describe the update in the box above. ShipLua drafts the tasks with sizes and order, and you pick which ones to keep.',
      done: false,
      action: (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => document.getElementById('home-composer')?.focus()}
        >
          <Sparkles aria-hidden />
          Ask
        </Button>
      ),
    },
    {
      title: 'Bring in the team',
      body: 'Invite developers, a project manager or an analyst. Each role sees and changes only what it should.',
      done: false,
      action: (
        <Button asChild size="sm" variant="ghost">
          <Link href={href('/team')}>
            Invite people <ArrowRight aria-hidden />
          </Link>
        </Button>
      ),
    },
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <ol className="overflow-hidden rounded-lg bg-surface hairline">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="flex flex-col gap-3 border-b border-line px-5 py-4 last:border-b-0 sm:flex-row sm:items-center"
          >
            <span
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs',
                step.done ? 'bg-fg text-bg' : 'text-fg-3 hairline',
              )}
            >
              {step.done ? <Check className="size-3.5" aria-label="Done" /> : index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn('text-sm font-medium', step.done ? 'text-fg-3' : 'text-fg')}>
                {step.title}
              </p>
              <p className="mt-0.5 text-sm text-fg-3">{step.body}</p>
            </div>
            {step.action}
          </li>
        ))}
      </ol>
      <p className="flex items-center gap-2 px-1 text-xs text-fg-3">
        <UserPlus aria-hidden className="size-3.5" />
        Joining someone else&apos;s studio? Open the invite link they sent you, and it appears in
        the studio menu.
      </p>
    </div>
  );
}
