'use client';

import type { TaskStatusDto, TaskSummaryDto } from '@luaflow/contracts';
import { ChevronRight, GitPullRequestArrow, MessageSquare } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { STATUS_LABEL, STATUS_ORDER } from '@/lib/work';
import { Avatar, PriorityIcon, StatusIcon } from './icons';
import { Picker } from './picker';
import { TaskContextMenu } from './task-context-menu';
import {
  DueDate,
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  TaskNumber,
  memberOptions,
  useTaskEditors,
  useWorkLookups,
} from './task-parts';

export function TaskRow({
  task,
  onOpen,
  showRelease = true,
  active,
}: {
  task: TaskSummaryDto;
  onOpen: (task: TaskSummaryDto) => void;
  showRelease?: boolean;
  active?: boolean;
}) {
  const editors = useTaskEditors(task);
  const lookups = useWorkLookups();
  const release = showRelease ? lookups.releaseName(task.releaseId) : null;
  const done = task.status === 'DONE' || task.status === 'CANCELED';
  return (
    <TaskContextMenu task={task} onOpen={onOpen}>
      <li
        data-task={task.number}
        className={cn(
          'group flex h-10 items-center gap-2.5 border-b border-line/60 px-3 last:border-b-0 hover:bg-surface-2/70 sm:px-4',
          active && 'bg-surface-2',
        )}
      >
        <Picker
          label={`Priority: ${task.priority}`}
          value={task.priority}
          options={PRIORITY_OPTIONS}
          onChange={editors.setPriority}
          trigger={
            <span className="flex size-6 items-center justify-center">
              <PriorityIcon priority={task.priority} title />
            </span>
          }
          className="hidden sm:inline-flex"
        />
        <TaskNumber number={task.number} className="hidden w-14 sm:block" />
        <Picker
          label={`Status: ${STATUS_LABEL[task.status]}`}
          value={task.status}
          options={STATUS_OPTIONS}
          onChange={editors.setStatus}
          trigger={
            <span className="flex size-6 items-center justify-center">
              <StatusIcon status={task.status} title />
            </span>
          }
        />
        <button
          type="button"
          onClick={() => onOpen(task)}
          className={cn(
            'min-w-0 flex-1 truncate text-left text-[13px] outline-none focus-visible:underline',
            done ? 'text-fg-3' : 'text-fg',
          )}
        >
          {task.title}
        </button>
        <span className="hidden items-center gap-1.5 md:flex">
          {task.openBlockers > 0 ? (
            <span
              className="inline-flex items-center gap-1 text-xs text-status-warn"
              title="Waiting on other tasks"
            >
              <GitPullRequestArrow aria-hidden className="size-3.5" />
              {task.openBlockers}
            </span>
          ) : null}
          {task.commentCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs text-fg-3">
              <MessageSquare aria-hidden className="size-3.5" />
              {task.commentCount}
            </span>
          ) : null}
          {task.labels.slice(0, 2).map((label) => (
            <span key={label} className="rounded-sm px-1.5 text-2xs leading-5 text-fg-2 hairline">
              {label}
            </span>
          ))}
          {release ? (
            <span className="max-w-36 truncate rounded-sm bg-surface-3 px-1.5 text-2xs leading-5 text-fg-2">
              {release}
            </span>
          ) : null}
        </span>
        <DueDate date={task.dueDate} done={done} className="w-20 text-right" />
        <Picker
          label={task.assignee ? `Assigned to ${task.assignee.displayName}` : 'Assign'}
          value={task.assignee?.userId ?? 'none'}
          options={memberOptions(lookups.members)}
          onChange={editors.setAssignee}
          align="end"
          trigger={
            <span className="flex size-6 items-center justify-center">
              <Avatar name={task.assignee?.displayName ?? null} />
            </span>
          }
        />
      </li>
    </TaskContextMenu>
  );
}

/** Tasks grouped by status, most active first. Done and canceled start folded. */
export function TaskList({
  tasks,
  onOpen,
  activeNumber,
  showRelease,
  groups = STATUS_ORDER,
}: {
  tasks: TaskSummaryDto[];
  onOpen: (task: TaskSummaryDto) => void;
  activeNumber?: number | undefined;
  showRelease?: boolean;
  groups?: TaskStatusDto[];
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({ DONE: false, CANCELED: false });
  return (
    <div className="overflow-hidden rounded-lg bg-surface hairline">
      {groups.map((status) => {
        const items = tasks.filter((task) => task.status === status);
        if (items.length === 0) return null;
        const expanded = open[status] ?? true;
        return (
          <section key={status} aria-label={STATUS_LABEL[status]}>
            <h3 className="sticky top-0 z-[1] border-b border-line bg-surface-2/95 backdrop-blur-sm">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen((state) => ({ ...state, [status]: !expanded }))}
                className="flex h-9 w-full items-center gap-2 px-3 text-left text-xs font-medium text-fg-2 hover:text-fg sm:px-4"
              >
                <ChevronRight
                  aria-hidden
                  className={cn('size-3.5 text-fg-3 transition-transform', expanded && 'rotate-90')}
                />
                <StatusIcon status={status} />
                {STATUS_LABEL[status]}
                <span className="font-normal text-fg-3 tabular-nums">{items.length}</span>
              </button>
            </h3>
            {expanded ? (
              <ul>
                {items.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    onOpen={onOpen}
                    active={task.number === activeNumber}
                    {...(showRelease !== undefined ? { showRelease } : {})}
                  />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
