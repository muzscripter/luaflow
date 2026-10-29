'use client';

import type {
  LiveOpsEventDto,
  MemberDto,
  ProjectDto,
  ReleaseDto,
  TaskPriorityDto,
  TaskStatusDto,
  TaskSummaryDto,
} from '@luaflow/contracts';
import { useOrg } from '@/components/app/org-context';
import { cn } from '@/lib/cn';
import { useEvents } from '@/lib/liveops';
import { useProjects } from '@/lib/queries';
import {
  PRIORITY_LABEL,
  PRIORITY_ORDER,
  STATUS_LABEL,
  daysFrom,
  dueLabel,
  isOpenStatus,
  localToday,
  taskPrefix,
  useMembers,
  useReleases,
  useWorkMutations,
} from '@/lib/work';
import { Avatar, PriorityIcon, StatusIcon } from './icons';
import type { PickerOption } from './picker';

/** Lookups every task view needs: who, which experience, which release, which event. */
export function useWorkLookups() {
  const { org } = useOrg();
  const members = useMembers(org.id);
  const releases = useReleases(org.id);
  const projects = useProjects(org.id);
  const events = useEvents(org.id);
  return {
    events: events.data ?? ([] as LiveOpsEventDto[]),
    eventName: (id: string | null) =>
      id ? (events.data?.find((event) => event.id === id)?.name ?? null) : null,
    members: members.data ?? ([] as MemberDto[]),
    releases: releases.data ?? ([] as ReleaseDto[]),
    projects: (projects.data ?? ([] as ProjectDto[])).filter((p) => p.status === 'ACTIVE'),
    releaseName: (id: string | null) =>
      id ? (releases.data?.find((release) => release.id === id)?.name ?? null) : null,
    projectName: (id: string | null) =>
      id ? (projects.data?.find((project) => project.id === id)?.name ?? null) : null,
  };
}

export const STATUS_OPTIONS: PickerOption<TaskStatusDto>[] = (
  ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'CANCELED'] as const
).map((status) => ({
  value: status,
  label: STATUS_LABEL[status],
  icon: <StatusIcon status={status} />,
}));

export const PRIORITY_OPTIONS: PickerOption<TaskPriorityDto>[] = PRIORITY_ORDER.map((priority) => ({
  value: priority,
  label: PRIORITY_LABEL[priority],
  icon: <PriorityIcon priority={priority} />,
}));

export function memberOptions(members: MemberDto[]): PickerOption<string>[] {
  return [
    { value: 'none', label: 'No one', icon: <Avatar name={null} /> },
    ...members.map((member) => ({
      value: member.userId,
      label: member.displayName,
      icon: <Avatar name={member.displayName} />,
    })),
  ];
}

export function DueDate({
  date,
  done,
  className,
}: {
  date: string | null;
  done?: boolean;
  className?: string;
}) {
  if (!date) return null;
  const today = localToday();
  const days = daysFrom(today, date);
  return (
    <time
      dateTime={date}
      className={cn(
        'shrink-0 text-xs tabular-nums',
        done
          ? 'text-fg-3'
          : days < 0
            ? 'text-status-overdue'
            : days <= 1
              ? 'text-status-warn'
              : 'text-fg-3',
        className,
      )}
      title={days < 0 && !done ? 'Overdue' : undefined}
    >
      {dueLabel(today, date)}
    </time>
  );
}

/** Status and priority pickers bound to one task. */
export function useTaskEditors(task: TaskSummaryDto) {
  const { org, csrfToken, can } = useOrg();
  const { updateTask } = useWorkMutations(org.id, csrfToken);
  const editable = can('task.write');
  return {
    setStatus: editable
      ? (status: TaskStatusDto) => updateTask.mutate({ id: task.id, body: { status } })
      : undefined,
    setPriority: editable
      ? (priority: TaskPriorityDto) => updateTask.mutate({ id: task.id, body: { priority } })
      : undefined,
    setAssignee: editable
      ? (value: string) =>
          updateTask.mutate({
            id: task.id,
            body: { assigneeId: value === 'none' ? null : value },
          })
      : undefined,
  };
}

export function TaskNumber({ number, className }: { number: number; className?: string }) {
  const { org } = useOrg();
  return (
    <span className={cn('shrink-0 font-mono text-xs text-fg-3 tabular-nums', className)}>
      {taskPrefix(org.slug)}-{number}
    </span>
  );
}

export function isOverdue(task: TaskSummaryDto): boolean {
  return Boolean(task.dueDate && isOpenStatus(task.status) && task.dueDate < localToday());
}
