'use client';

import type {
  ActivityItemDto,
  AttentionItemDto,
  CommandCenterDto,
  TaskSummaryDto,
} from '@luaflow/contracts';
import { Check, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { computeDelta, DashCard, Kpi, KpiRow } from '@/components/dash';
import { BarChart } from '@/components/dash/charts/bar-chart';
import { formatShortDate } from '@/components/dash/charts/theme';
import { Button } from '@/components/ui/button';
import { DraftList, useTaskDrafts } from '@/components/work/task-drafts';
import { Avatar, StatusIcon } from '@/components/work/icons';
import { NewReleaseDialog, ReleaseBar, TargetDate } from '@/components/work/release-parts';
import { DueDate, TaskNumber } from '@/components/work/task-parts';
import { cn } from '@/lib/cn';
import { formatNumber, timeAgo } from '@/lib/format';
import { PRIORITY_LABEL, STATUS_LABEL, taskPrefix } from '@/lib/work';
import { Section, SectionLink } from './section';

/** Tasks and updates on Home: what needs a person, and what the team did. */

/** Every Home list stops at five rows; the section link opens the rest. */
const ROWS = 5;

export function WorkKpis({ data }: { data: CommandCenterDto }) {
  const { href } = useOrg();
  return (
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
  );
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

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

const PROPOSALS_SHOWN = 3;

/** Task proposals from agents and coding tools waiting for a person. Hidden when there are none. */
export function Proposals() {
  const { org, href } = useOrg();
  const drafts = useTaskDrafts(org.id);
  const pending = (drafts.data ?? []).filter((draft) => draft.status === 'PENDING');
  if (pending.length === 0) return null;
  return (
    <Section
      title="Waiting for you"
      action={
        <SectionLink href={href('/inbox')}>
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

export function Attention({ items }: { items: AttentionItemDto[] }) {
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

export function Releases({ data, tasks }: { data: CommandCenterDto; tasks: TaskSummaryDto[] }) {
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

export function ActivityFeed({ items }: { items: ActivityItemDto[] }) {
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

export function MyWork({ tasks }: { tasks: TaskSummaryDto[] }) {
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

export function Workload({ rows }: { rows: CommandCenterDto['workload'] }) {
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

/** The last `count` days ending today, as YYYY-MM-DD. */
function daysEnding(today: string, count: number): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(end - (count - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}

/** Tasks finished per day over the last 28 days: grey bars, today and the hovered day in blue. */
export function DoneChart({ today, done }: { today: string; done: readonly number[] }) {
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
