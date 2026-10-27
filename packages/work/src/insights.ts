import {
  OPEN_TASK_STATUSES,
  type AttentionItemDto,
  type ReleaseReadinessDto,
  type SeverityDto,
  type TaskPriorityDto,
  type TaskStatusDto,
} from '@luaflow/contracts';
import { daysBetween } from './dates.js';

export interface TaskFacts {
  id: string;
  number: number;
  title: string;
  status: TaskStatusDto;
  priority: TaskPriorityDto;
  dueDate: string | null;
  assigneeId: string | null;
  releaseId: string | null;
  openBlockers: number;
}

export interface ReleaseFacts {
  id: string;
  name: string;
  targetDate: string | null;
  status: 'PLANNED' | 'IN_PROGRESS' | 'RELEASED' | 'CANCELED';
  readiness: ReleaseReadinessDto;
}

export interface EventFacts {
  id: string;
  name: string;
  startsAt: Date;
  endsAt: Date;
  status: 'PLANNED' | 'COMPLETED' | 'CANCELED';
  remindBeforeMinutes: number | null;
  readiness: ReleaseReadinessDto;
}

/** Default lead time for an event with no reminder set: one day. */
const EVENT_LEAD_MINUTES = 1440;
/** Ended events ask for a review for this long, then drop off the list. */
const REVIEW_WINDOW_MS = 14 * 86_400_000;

function hoursUntil(from: Date, to: Date): string {
  const hours = Math.max(1, Math.round((to.getTime() - from.getTime()) / 3_600_000));
  if (hours < 48) return hours === 1 ? 'in 1 hour' : `in ${hours} hours`;
  return `in ${Math.round(hours / 24)} days`;
}

/** Events about to start or live with open work, and ended events still waiting for a review. */
export function eventAttention(events: readonly EventFacts[], now: Date): AttentionItemDto[] {
  const items: AttentionItemDto[] = [];
  for (const event of events) {
    if (event.status !== 'PLANNED') continue;
    const target = { type: 'event' as const, eventId: event.id };
    const r = event.readiness;
    const lead = (event.remindBeforeMinutes ?? EVENT_LEAD_MINUTES) * 60_000;
    if (now >= event.endsAt) {
      if (now.getTime() - event.endsAt.getTime() <= REVIEW_WINDOW_MS) {
        items.push({
          kind: 'event_review',
          level: 'warning',
          title: `${event.name} has ended`,
          detail: 'Write what happened and mark it complete.',
          target,
        });
      }
      continue;
    }
    const live = now >= event.startsAt;
    if (!live && event.startsAt.getTime() - now.getTime() > lead) continue;
    if (r.open === 0 && !live) continue;
    const when = live ? 'is live' : `starts ${hoursUntil(now, event.startsAt)}`;
    const work =
      r.open === 0
        ? 'All prep tasks are done.'
        : `${r.open} of ${r.total} prep ${r.total === 1 ? 'task' : 'tasks'} still open${r.blocked > 0 ? `, ${r.blocked} blocked` : ''}.`;
    items.push({
      kind: 'event_soon',
      level: r.open > 0 ? 'critical' : 'warning',
      title: `${event.name} ${when}`,
      detail: work,
      target,
    });
  }
  return items;
}

export interface FindingFacts {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  severity: SeverityDto;
}

const OPEN: ReadonlySet<TaskStatusDto> = new Set(OPEN_TASK_STATUSES);

export const isOpen = (status: TaskStatusDto): boolean => OPEN.has(status);

const isHighPriority = (priority: TaskPriorityDto): boolean =>
  priority === 'URGENT' || priority === 'HIGH';

export function computeReadiness(tasks: readonly TaskFacts[], today: string): ReleaseReadinessDto {
  const counted = tasks.filter((task) => task.status !== 'CANCELED');
  const open = counted.filter((task) => isOpen(task.status));
  const done = counted.length - open.length;
  return {
    total: counted.length,
    done,
    open: open.length,
    blocked: open.filter((task) => task.openBlockers > 0).length,
    highPriorityOpen: open.filter((task) => isHighPriority(task.priority)).length,
    overdue: open.filter((task) => task.dueDate !== null && task.dueDate < today).length,
    unassigned: open.filter((task) => task.assigneeId === null).length,
    percent: counted.length === 0 ? 0 : Math.round((done / counted.length) * 100),
  };
}

/** Why a release is at risk, or null. Plain rules so the reason can be shown as is. */
export function releaseRisk(release: ReleaseFacts, today: string): AttentionItemDto | null {
  if (release.status === 'RELEASED' || release.status === 'CANCELED' || !release.targetDate) {
    return null;
  }
  const days = daysBetween(today, release.targetDate);
  const r = release.readiness;
  const target = { type: 'release' as const, releaseId: release.id };
  if (days < 0) {
    return {
      kind: 'release_at_risk',
      level: 'critical',
      title: `${release.name} is past its target date`,
      detail: `${r.open} of ${r.total} tasks still open. Ship it, move the date or cut scope.`,
      target,
    };
  }
  if (days > 14 || r.open === 0) {
    return null;
  }
  const problems: string[] = [];
  if (r.blocked > 0) problems.push(`${r.blocked} blocked`);
  if (r.overdue > 0) problems.push(`${r.overdue} overdue`);
  if (r.unassigned > 0) problems.push(`${r.unassigned} unassigned`);
  // Expect roughly even progress over the last two weeks.
  const behind = r.percent < Math.min(100, Math.round(((14 - days) / 14) * 100)) - 25;
  if (problems.length === 0 && !behind) {
    return null;
  }
  const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  return {
    kind: 'release_at_risk',
    level: days <= 3 ? 'critical' : 'warning',
    title: `${release.name} is due ${when} at ${r.percent}% done`,
    detail:
      problems.length > 0
        ? `${r.open} open: ${problems.join(', ')}.`
        : `${r.open} tasks still open.`,
    target,
  };
}

const taskTarget = (task: TaskFacts) => ({
  type: 'task' as const,
  taskId: task.id,
  number: task.number,
});

/**
 * What needs a person today, most serious first. Every item names its evidence in `detail`
 * so the reader can check it rather than trust it.
 */
export function buildAttention(input: {
  today: string;
  tasks: readonly TaskFacts[];
  releases: readonly ReleaseFacts[];
  untrackedCriticalFindings: readonly FindingFacts[];
  events?: readonly EventFacts[];
  now?: Date;
  limit?: number;
}): AttentionItemDto[] {
  const { today } = input;
  const items: AttentionItemDto[] = input.events
    ? eventAttention(input.events, input.now ?? new Date())
    : [];
  const open = input.tasks.filter((task) => isOpen(task.status));

  for (const release of input.releases) {
    const risk = releaseRisk(release, today);
    if (risk) items.push(risk);
  }

  for (const finding of input.untrackedCriticalFindings) {
    items.push({
      kind: 'critical_finding',
      level: 'critical',
      title: finding.title,
      detail: `Critical Guardian finding in ${finding.projectName} with no task yet.`,
      target: { type: 'finding', projectId: finding.projectId, findingId: finding.id },
    });
  }

  const overdue = open
    .filter((task) => task.dueDate !== null && task.dueDate < today)
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
  for (const task of overdue) {
    const days = daysBetween(task.dueDate ?? today, today);
    items.push({
      kind: 'overdue_task',
      level: isHighPriority(task.priority) ? 'critical' : 'warning',
      title: task.title,
      detail: `${days === 1 ? '1 day' : `${days} days`} overdue${task.assigneeId ? '' : ', no one assigned'}.`,
      target: taskTarget(task),
    });
  }

  for (const task of open) {
    if (task.openBlockers > 0 && isHighPriority(task.priority)) {
      items.push({
        kind: 'blocked_task',
        level: 'warning',
        title: task.title,
        detail: `Waiting on ${task.openBlockers} open ${task.openBlockers === 1 ? 'task' : 'tasks'}.`,
        target: taskTarget(task),
      });
    }
    if (task.priority === 'URGENT' && task.assigneeId === null) {
      items.push({
        kind: 'unassigned_urgent',
        level: 'warning',
        title: task.title,
        detail: 'Urgent and no one is assigned.',
        target: taskTarget(task),
      });
    }
  }

  const seen = new Set<string>();
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        (a.item.level === b.item.level ? 0 : a.item.level === 'critical' ? -1 : 1) ||
        a.index - b.index,
    )
    .map(({ item }) => item)
    .filter((item) => {
      // One line per task: an overdue task that is also blocked shows once.
      const key =
        item.target.type === 'task'
          ? item.target.taskId
          : `${item.kind}:${JSON.stringify(item.target)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, input.limit ?? 8);
}
