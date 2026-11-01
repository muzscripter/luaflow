'use client';

import type { TaskStatusDto, TaskSummaryDto } from '@luaflow/contracts';
import { GitPullRequestArrow } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { useOrg } from '@/components/app/org-context';
import { cn } from '@/lib/cn';
import { TaskContextMenu } from './task-context-menu';
import { BOARD_COLUMNS, STATUS_LABEL, rankBetween, useWorkMutations } from '@/lib/work';
import { Avatar, PriorityIcon, StatusIcon } from './icons';
import { Picker } from './picker';
import { DueDate, STATUS_OPTIONS, TaskNumber, useTaskEditors, useWorkLookups } from './task-parts';

function Card({
  task,
  onOpen,
  draggable,
  onDragStart,
}: {
  task: TaskSummaryDto;
  onOpen: (task: TaskSummaryDto) => void;
  draggable: boolean;
  onDragStart: (event: DragEvent, task: TaskSummaryDto) => void;
}) {
  const editors = useTaskEditors(task);
  const lookups = useWorkLookups();
  const release = lookups.releaseName(task.releaseId);
  return (
    <TaskContextMenu task={task} onOpen={onOpen}>
      <li
        draggable={draggable}
        onDragStart={(event) => onDragStart(event, task)}
        data-task={task.number}
        className={cn(
          'rounded-md bg-surface p-3 hairline hover:bg-surface-2',
          draggable && 'cursor-grab active:cursor-grabbing',
        )}
      >
        <div className="flex items-center gap-2">
          <TaskNumber number={task.number} />
          <span className="flex-1" />
          <PriorityIcon priority={task.priority} title />
          <Avatar name={task.assignee?.displayName ?? null} />
        </div>
        <button
          type="button"
          onClick={() => onOpen(task)}
          className="mt-1.5 block w-full text-left text-sm leading-snug text-fg outline-none focus-visible:underline"
        >
          {task.title}
        </button>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* Keyboard and touch users move cards with the status menu instead of dragging. */}
          <Picker
            label="Move to"
            value={task.status}
            options={STATUS_OPTIONS}
            onChange={editors.setStatus}
            trigger={
              <span className="flex items-center gap-1.5 px-1 text-xs text-fg-3">
                <StatusIcon status={task.status} />
                <span className="sm:hidden">{STATUS_LABEL[task.status]}</span>
              </span>
            }
          />
          <DueDate date={task.dueDate} done={task.status === 'DONE'} />
          {task.openBlockers > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs text-status-warn">
              <GitPullRequestArrow aria-hidden className="size-3.5" />
              Waiting on {task.openBlockers}
            </span>
          ) : null}
          {release ? <span className="truncate text-xs text-fg-3">{release}</span> : null}
        </div>
      </li>
    </TaskContextMenu>
  );
}

export function TaskBoard({
  tasks,
  onOpen,
}: {
  tasks: TaskSummaryDto[];
  onOpen: (task: TaskSummaryDto) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const { updateTask } = useWorkMutations(org.id, csrfToken);
  const editable = can('task.write');
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<{ status: TaskStatusDto; index: number } | null>(null);

  const columns = BOARD_COLUMNS.map((status) => ({
    status,
    items: tasks
      .filter((task) => task.status === status)
      .sort((a, b) => a.rank - b.rank || a.number - b.number),
  }));

  function onDragStart(event: DragEvent, task: TaskSummaryDto) {
    event.dataTransfer.setData('text/plain', task.id);
    event.dataTransfer.effectAllowed = 'move';
    setDragging(task.id);
  }

  function indexAt(event: DragEvent<HTMLElement>, count: number): number {
    const cards = [...event.currentTarget.querySelectorAll<HTMLElement>('li[data-task]')];
    const y = event.clientY;
    const index = cards.findIndex((card) => {
      const box = card.getBoundingClientRect();
      return y < box.top + box.height / 2;
    });
    return index === -1 ? count : index;
  }

  function onDrop(event: DragEvent<HTMLElement>, status: TaskStatusDto) {
    event.preventDefault();
    const id = event.dataTransfer.getData('text/plain') || dragging;
    setDragging(null);
    setOver(null);
    const task = tasks.find((item) => item.id === id);
    if (!task) return;
    const column = columns.find((c) => c.status === status)?.items.filter((t) => t.id !== id) ?? [];
    const index = Math.min(indexAt(event, column.length), column.length);
    const rank = rankBetween(column[index - 1]?.rank, column[index]?.rank);
    if (task.status === status && task.rank === rank) return;
    updateTask.mutate({
      id: task.id,
      body: task.status === status ? { rank } : { status, rank },
    });
  }

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div className="grid min-w-[1040px] grid-cols-5 gap-3">
        {columns.map(({ status, items }) => (
          <section
            key={status}
            aria-label={STATUS_LABEL[status]}
            onDragOver={(event) => {
              if (!editable || !dragging) return;
              event.preventDefault();
              setOver({ status, index: indexAt(event, items.length) });
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={(event) => onDrop(event, status)}
            className={cn(
              'flex min-h-64 flex-col rounded-lg bg-bg-subtle p-2 hairline',
              over?.status === status && 'shadow-[inset_0_0_0_1px_var(--color-accent)]',
            )}
          >
            <h3 className="flex items-center gap-2 px-1.5 pt-1 pb-2.5 text-xs font-medium text-fg-2">
              <StatusIcon status={status} />
              {STATUS_LABEL[status]}
              <span className="font-normal text-fg-3 tabular-nums">{items.length}</span>
            </h3>
            <ul className="flex flex-1 flex-col gap-2">
              {items.map((task) => (
                <Card
                  key={task.id}
                  task={task}
                  onOpen={onOpen}
                  draggable={editable}
                  onDragStart={onDragStart}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
