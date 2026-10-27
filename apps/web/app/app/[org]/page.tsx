'use client';

import type {
  ActivityItemDto,
  AttentionItemDto,
  CommandCenterDto,
  ProjectDto,
  TaskSummaryDto,
} from '@luaflow/contracts';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { PageSkeleton, QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { Sparkline } from '@/components/ui/sparkline';
import { GameCards } from '@/components/app/game-cards';
import { DraftList, useTaskDrafts } from '@/components/work/task-drafts';
import { Avatar, StatusIcon } from '@/components/work/icons';
import { NewReleaseDialog, ReleaseBar, TargetDate } from '@/components/work/release-parts';
import { NewTaskDialog } from '@/components/work/new-task-dialog';
import { DueDate, TaskNumber } from '@/components/work/task-parts';
import { cn } from '@/lib/cn';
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
      <header className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 lg:px-8 lg:pt-12">
        <p className="text-sm text-fg-3">
          {formatLongDay(data.today)}
          {firstName ? `, ${firstName}` : ''}
        </p>
        <h1 className="mt-3 max-w-4xl text-[28px] leading-[1.1] font-semibold tracking-[-0.035em] text-balance sm:text-[40px] lg:text-[46px]">
          {empty ? `${org.name} is set up. Plan the first piece of work.` : headline(data)}
        </h1>
        <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line hairline sm:grid-cols-3 lg:grid-cols-6">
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
      </header>
      <PageBody className="space-y-10 lg:space-y-12">
        {active.length > 0 ? (
          <Section
            title="Your games"
            action={<SectionLink href={href('/experiences')}>All experiences</SectionLink>}
          >
            <GameCards projects={active} limit={6} />
          </Section>
        ) : null}
        {empty ? (
          <FirstSteps hasExperiences={active.length > 0} />
        ) : (
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-12">
            <div className="min-w-0 space-y-10 lg:space-y-12">
              <Proposals />
              <Attention items={data.attention} />
              <Releases data={data} tasks={tasks.data ?? []} />
              <ActivityFeed items={data.activity} />
            </div>
            <div className="min-w-0 space-y-10">
              <MyWork tasks={data.myTasks} />
              <Workload rows={data.workload} />
            </div>
          </div>
        )}
      </PageBody>
    </>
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
  critical_finding: 'Guardian',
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
      return data.from === 'finding' ? 'made a task from a Guardian finding' : 'created';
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
      body: 'Link the Roblox experience you run so audits, health and tasks know which game they belong to.',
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
      body: 'Add tasks with owners and due dates, or turn Guardian findings into tasks from an audit report.',
      done: false,
      action: <NewTaskDialog hotkey={false} trigger={<Button size="sm">New task</Button>} />,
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
    <ol className="max-w-3xl overflow-hidden rounded-lg bg-surface hairline">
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
  );
}
