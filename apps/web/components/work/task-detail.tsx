'use client';

import type { TaskDetailDto, TaskEventDto, TaskSummaryDto } from '@luaflow/contracts';
import { GitPullRequestArrow, Loader2, ShieldAlert, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/field';
import { SeverityBadge } from '@/components/ui/severity';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useDocs } from '@/lib/docs';
import { timeAgo } from '@/lib/format';
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  formatDay,
  taskPrefix,
  useTask,
  useDeleteTaskWithUndo,
  useTasks,
  useWorkMutations,
} from '@/lib/work';
import { Avatar, PriorityIcon, StatusIcon } from './icons';
import { Picker } from './picker';
import { PRIORITY_OPTIONS, STATUS_OPTIONS, memberOptions, useWorkLookups } from './task-parts';

/** The spec or plan a task carries out: a picker for editors, a link to the doc for everyone. */
function TaskDoc({
  task,
  editable,
  onChange,
}: {
  task: TaskDetailDto;
  editable: boolean;
  onChange: (docId: string | null) => void;
}) {
  const { org, href } = useOrg();
  const docs = useDocs(org.id);
  const open = task.doc ? (
    <Link
      href={href(`/library/docs/${task.doc.id}`)}
      className="truncate px-1.5 text-sm text-fg-2 underline-offset-2 hover:text-fg hover:underline"
    >
      {task.doc.title}
    </Link>
  ) : null;
  if (!editable) return open ?? <span className="px-1.5">None</span>;
  const items = docs.data ?? [];
  return (
    <div className="min-w-0 space-y-1">
      <Select
        aria-label="Doc"
        value={task.doc?.id ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        disabled={docs.isPending}
        className="[&_.field-select]:h-8"
      >
        <option value="">None</option>
        {task.doc && !items.some((doc) => doc.id === task.doc?.id) ? (
          <option value={task.doc.id}>{task.doc.title}</option>
        ) : null}
        {items.map((doc) => (
          <option key={doc.id} value={doc.id}>
            {doc.title}
          </option>
        ))}
      </Select>
      {open}
    </div>
  );
}

function errorText(error: unknown): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.body.message : 'That change was not saved. Try again.';
}

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-2 py-1">
      <dt className="text-xs text-fg-3">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

const EVENT_TEXT: Record<TaskEventDto['kind'], (data: Record<string, unknown> | null) => string> = {
  created: (data) =>
    data?.from === 'finding' ? 'created this from a code review finding' : 'created this task',
  status: (data) =>
    `moved this to ${STATUS_LABEL[data?.to as keyof typeof STATUS_LABEL] ?? 'a new status'}`,
  priority: (data) =>
    `set priority to ${PRIORITY_LABEL[data?.to as keyof typeof PRIORITY_LABEL] ?? 'a new value'}`,
  assignee: (data) => (data?.to ? 'changed the assignee' : 'removed the assignee'),
  due_date: (data) =>
    typeof data?.to === 'string'
      ? `set the due date to ${formatDay(data.to)}`
      : 'removed the due date',
  release: (data) => (data?.to ? 'moved this to an update' : 'removed this from its update'),
  event: (data) =>
    data?.to ? 'linked this to a LiveOps event' : 'removed this from its LiveOps event',
  doc: (data) => (data?.to ? 'linked a doc' : 'removed the linked doc'),
  project: () => 'changed the experience',
  title: () => 'renamed this task',
  description: () => 'edited the description',
  labels: () => 'changed the labels',
  dependency_added: (data) =>
    `made this wait on ${typeof data?.number === 'number' ? `task ${data.number}` : 'a task'}`,
  dependency_removed: (data) =>
    `stopped this waiting on ${typeof data?.number === 'number' ? `task ${data.number}` : 'a task'}`,
  commented: () => 'commented',
};

function TaskLink({
  task,
}: {
  task: { number: number; title: string; status: TaskSummaryDto['status'] };
}) {
  const { org, href } = useOrg();
  return (
    <Link
      href={href(`/tasks?task=${task.number}`)}
      scroll={false}
      className="flex min-w-0 items-center gap-2 rounded-sm py-1 text-sm hover:text-fg"
    >
      <StatusIcon status={task.status} />
      <span className="font-mono text-xs text-fg-3">
        {taskPrefix(org.slug)}-{task.number}
      </span>
      <span className="truncate text-fg-2">{task.title}</span>
    </Link>
  );
}

function Dependencies({ task, editable }: { task: TaskDetailDto; editable: boolean }) {
  const { org, csrfToken } = useOrg();
  const { addDependency, removeDependency } = useWorkMutations(org.id, csrfToken);
  const candidates = useTasks(org.id, { status: 'BACKLOG,TODO,IN_PROGRESS,IN_REVIEW' });
  const taken = new Set([task.id, ...task.blockedBy.map((t) => t.id)]);
  const options = (candidates.data ?? []).filter((t) => !taken.has(t.id));
  const error = errorText(addDependency.error ?? removeDependency.error);

  return (
    <section aria-label="Dependencies" className="space-y-3">
      <div>
        <h3 className="text-xs font-medium text-fg-3">Waiting on</h3>
        {task.blockedBy.length === 0 ? (
          <p className="mt-1 text-sm text-fg-3">Nothing. This task can start.</p>
        ) : (
          <ul className="mt-1">
            {task.blockedBy.map((blocker) => (
              <li key={blocker.id} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <TaskLink task={blocker} />
                </div>
                {editable ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    aria-label={`Stop waiting on ${blocker.title}`}
                    onClick={() =>
                      removeDependency.mutate({ id: task.id, blockedById: blocker.id })
                    }
                  >
                    <X aria-hidden className="!size-3.5" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {editable && options.length > 0 ? (
          <Select
            aria-label="Add a task this one waits on"
            className="mt-2"
            value=""
            onChange={(event) => {
              if (event.target.value) {
                addDependency.mutate({ id: task.id, blockedById: event.target.value });
              }
            }}
          >
            <option value="">Add a task this waits on…</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {taskPrefix(org.slug)}-{option.number} {option.title}
              </option>
            ))}
          </Select>
        ) : null}
      </div>
      {task.blocking.length > 0 ? (
        <div>
          <h3 className="text-xs font-medium text-fg-3">Holding up</h3>
          <ul className="mt-1">
            {task.blocking.map((blocked) => (
              <li key={blocked.id}>
                <TaskLink task={blocked} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <FormError message={error} />
    </section>
  );
}

function Activity({ task }: { task: TaskDetailDto }) {
  const { org, csrfToken, can } = useOrg();
  const { comment } = useWorkMutations(org.id, csrfToken);
  const [draft, setDraft] = useState('');
  const items = [
    ...task.events
      .filter((event) => event.kind !== 'commented')
      .map((event) => ({ type: 'event' as const, at: event.createdAt, event })),
    ...task.comments.map((item) => ({
      type: 'comment' as const,
      at: item.createdAt,
      comment: item,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    await comment.mutateAsync({ id: task.id, body: draft.trim() }).then(
      () => setDraft(''),
      () => undefined,
    );
  }

  return (
    <section aria-label="Activity">
      <h3 className="text-xs font-medium text-fg-3">Activity</h3>
      <ol className="mt-3 space-y-3">
        {items.map((item) =>
          item.type === 'event' ? (
            <li key={item.event.id} className="flex items-center gap-2 text-xs text-fg-3">
              <Avatar name={item.event.actor.displayName} className="size-4 text-[8px]" />
              <span className="min-w-0">
                <span className="text-fg-2">{item.event.actor.displayName ?? 'shipLua'}</span>{' '}
                {EVENT_TEXT[item.event.kind](item.event.data)}
              </span>
              <time dateTime={item.at} className="ml-auto shrink-0">
                {timeAgo(item.at)}
              </time>
            </li>
          ) : (
            <li key={item.comment.id} className="rounded-md bg-surface-2 p-3 hairline">
              <div className="flex items-center gap-2 text-xs">
                <Avatar
                  name={item.comment.author?.displayName ?? null}
                  className="size-4 text-[8px]"
                />
                <span className="font-medium text-fg">{item.comment.author?.displayName}</span>
                <time dateTime={item.at} className="text-fg-3">
                  {timeAgo(item.at)}
                </time>
              </div>
              <p className="mt-1.5 text-sm whitespace-pre-wrap text-fg-2">{item.comment.body}</p>
            </li>
          ),
        )}
      </ol>
      {can('task.comment') ? (
        <form onSubmit={(event) => void onSubmit(event)} className="mt-4 space-y-2">
          <Textarea
            aria-label="Comment"
            value={draft}
            maxLength={5000}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void onSubmit(event);
              }
            }}
            placeholder="Leave a comment"
            className="min-h-20 font-sans text-sm leading-6"
          />
          <FormError message={errorText(comment.error)} />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={!draft.trim() || comment.isPending}>
              {comment.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Comment
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

/** Everything about one task, editable in place for members who can change tasks. */
export function TaskDetail({
  number,
  onClose,
  onDeleted,
}: {
  number: number;
  onClose?: () => void;
  onDeleted?: () => void;
}) {
  const { org, csrfToken, can, href } = useOrg();
  const query = useTask(org.id, number);
  const lookups = useWorkLookups();
  const { updateTask } = useWorkMutations(org.id, csrfToken);
  const deleteWithUndo = useDeleteTaskWithUndo(org.id, csrfToken);
  const editable = can('task.write');

  if (query.isPending) {
    return (
      <div className="flex h-40 items-center justify-center text-fg-3">
        <Loader2 className="size-4 animate-spin" aria-label="Loading task" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="p-6 text-sm text-fg-2">
        {query.error instanceof ApiError && query.error.status === 404
          ? 'This task no longer exists.'
          : 'The task could not be loaded.'}
      </div>
    );
  }
  const task = query.data;
  const update = (body: Parameters<typeof updateTask.mutate>[0]['body']) =>
    updateTask.mutate({ id: task.id, body });
  const set = editable ? update : undefined;

  return (
    <article
      className="flex min-h-full flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]"
      key={task.id}
    >
      <div className="min-w-0 space-y-4 px-5 pt-5 sm:px-6 sm:pt-6 lg:col-start-1 lg:row-start-1">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-fg-3">
            {taskPrefix(org.slug)}-{task.number}
          </span>
          {task.createdByType === 'AGENT' ? (
            <span className="text-2xs text-fg-3">Proposed by shipLua</span>
          ) : null}
          <span className="flex-1" />
          {onClose ? (
            <Button variant="ghost" size="icon" aria-label="Close task" onClick={onClose}>
              <X aria-hidden />
            </Button>
          ) : null}
        </div>
        {editable ? (
          <Input
            aria-label="Title"
            defaultValue={task.title}
            maxLength={200}
            onBlur={(event) => {
              const title = event.target.value.trim();
              if (title && title !== task.title) update({ title });
              else event.target.value = task.title;
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            className="h-auto border-0 bg-transparent px-0 text-lg font-semibold tracking-[-0.01em] shadow-none focus-visible:shadow-none"
          />
        ) : (
          <h2 className="text-lg font-semibold tracking-[-0.01em]">{task.title}</h2>
        )}
      </div>

      <aside className="mx-5 mt-4 border-y border-line py-3 sm:mx-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:m-0 lg:border-y-0 lg:border-l lg:p-6">
        <dl>
          <Property label="Status">
            <Picker
              label="Change status"
              value={task.status}
              options={STATUS_OPTIONS}
              onChange={set ? (status) => set({ status }) : undefined}
              trigger={
                <span className="flex items-center gap-2 px-1.5 py-1">
                  <StatusIcon status={task.status} />
                  {STATUS_LABEL[task.status]}
                </span>
              }
            />
          </Property>
          <Property label="Priority">
            <Picker
              label="Change priority"
              value={task.priority}
              options={PRIORITY_OPTIONS}
              onChange={set ? (priority) => set({ priority }) : undefined}
              trigger={
                <span className="flex items-center gap-2 px-1.5 py-1">
                  <PriorityIcon priority={task.priority} />
                  {PRIORITY_LABEL[task.priority]}
                </span>
              }
            />
          </Property>
          <Property label="Assignee">
            <Picker
              label="Change assignee"
              value={task.assignee?.userId ?? 'none'}
              options={memberOptions(lookups.members)}
              onChange={
                set ? (value) => set({ assigneeId: value === 'none' ? null : value }) : undefined
              }
              trigger={
                <span className="flex min-w-0 items-center gap-2 px-1.5 py-1">
                  <Avatar name={task.assignee?.displayName ?? null} />
                  <span className={cn('truncate', !task.assignee && 'text-fg-3')}>
                    {task.assignee?.displayName ?? 'No one'}
                  </span>
                </span>
              }
            />
          </Property>
          <Property label="Due date">
            {editable ? (
              <Input
                type="date"
                aria-label="Due date"
                defaultValue={task.dueDate ?? ''}
                onChange={(event) => update({ dueDate: event.target.value || null })}
                className="h-8"
              />
            ) : (
              <span className="px-1.5">{task.dueDate ? formatDay(task.dueDate) : 'None'}</span>
            )}
          </Property>
          <Property label="Update">
            {editable ? (
              <Select
                aria-label="Update"
                value={task.releaseId ?? ''}
                onChange={(event) => update({ releaseId: event.target.value || null })}
                className="[&_.field-select]:h-8"
              >
                <option value="">None</option>
                {lookups.releases.map((release) => (
                  <option key={release.id} value={release.id}>
                    {release.name}
                  </option>
                ))}
              </Select>
            ) : (
              <span className="px-1.5">{lookups.releaseName(task.releaseId) ?? 'None'}</span>
            )}
          </Property>
          <Property label="Event">
            {editable ? (
              <Select
                aria-label="LiveOps event"
                value={task.eventId ?? ''}
                onChange={(event) => update({ eventId: event.target.value || null })}
                className="[&_.field-select]:h-8"
              >
                <option value="">None</option>
                {lookups.events
                  .filter((event) => event.status === 'PLANNED' || event.id === task.eventId)
                  .map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.name}
                    </option>
                  ))}
              </Select>
            ) : (
              <span className="px-1.5">{lookups.eventName(task.eventId) ?? 'None'}</span>
            )}
          </Property>
          <Property label="Experience">
            {editable ? (
              <Select
                aria-label="Experience"
                value={task.projectId ?? ''}
                onChange={(event) => update({ projectId: event.target.value || null })}
                className="[&_.field-select]:h-8"
              >
                <option value="">Whole studio</option>
                {lookups.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </Select>
            ) : (
              <span className="px-1.5">
                {lookups.projectName(task.projectId) ?? 'Whole studio'}
              </span>
            )}
          </Property>
          <Property label="Labels">
            {editable ? (
              <Input
                aria-label="Labels"
                defaultValue={task.labels.join(', ')}
                placeholder="None"
                className="h-8"
                onBlur={(event) => {
                  const labels = event.target.value
                    .split(',')
                    .map((label) => label.trim().toLowerCase())
                    .filter(Boolean);
                  if (labels.join(',') !== task.labels.join(',')) update({ labels });
                }}
              />
            ) : (
              <span className="px-1.5">{task.labels.join(', ') || 'None'}</span>
            )}
          </Property>
          <Property label="Doc">
            <TaskDoc task={task} editable={editable} onChange={(docId) => update({ docId })} />
          </Property>
          {task.conversation ? (
            <Property label="From">
              <Link
                href={href(`/ai?c=${task.conversation.id}`)}
                className="truncate px-1.5 text-sm text-fg-2 underline-offset-2 hover:text-fg hover:underline"
              >
                {task.conversation.title ?? 'AI conversation'}
              </Link>
            </Property>
          ) : null}
        </dl>
        <FormError message={errorText(updateTask.error)} />
        <p className="mt-4 text-xs text-fg-3">
          Created {timeAgo(task.createdAt)}
          {task.createdBy ? ` by ${task.createdBy.displayName}` : ''}
        </p>
        {task.openBlockers > 0 ? (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-status-warn">
            <GitPullRequestArrow aria-hidden className="size-3.5" />
            Waiting on {task.openBlockers} open {task.openBlockers === 1 ? 'task' : 'tasks'}
          </p>
        ) : null}
        {can('task.delete') ? (
          <Button
            variant="ghost"
            size="sm"
            className="mt-6 text-fg-3 hover:text-danger"
            onClick={() => {
              deleteWithUndo(task, `${taskPrefix(org.slug)}-${task.number}`);
              onDeleted?.();
            }}
          >
            <Trash2 aria-hidden />
            Delete task
          </Button>
        ) : null}
      </aside>

      <div className="min-w-0 space-y-6 p-5 sm:p-6 lg:col-start-1 lg:row-start-2">
        {editable ? (
          <Textarea
            aria-label="Description"
            defaultValue={task.description ?? ''}
            maxLength={10_000}
            placeholder="Add a description"
            onBlur={(event) => {
              const description = event.target.value.trim();
              if (description !== (task.description ?? ''))
                update({ description: description || null });
            }}
            className="min-h-16 resize-none bg-transparent px-0 [field-sizing:content] font-sans text-sm leading-6 text-fg-2 shadow-none focus-visible:bg-bg-subtle focus-visible:px-3"
          />
        ) : task.description ? (
          <p className="text-sm leading-6 whitespace-pre-wrap text-fg-2">{task.description}</p>
        ) : null}

        {task.finding ? (
          <Link
            href={href(`/experiences/${task.finding.projectId}`)}
            className="flex items-center gap-3 rounded-md bg-surface-2 px-3 py-2.5 hairline hover:bg-surface-3"
          >
            <ShieldAlert aria-hidden className="size-4 shrink-0 text-fg-3" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{task.finding.title}</span>
              {task.finding.scriptPath ? (
                <span className="block truncate font-mono text-2xs text-fg-3">
                  {task.finding.scriptPath}
                  {task.finding.line ? `:${task.finding.line}` : ''}
                </span>
              ) : null}
            </span>
            <SeverityBadge severity={task.finding.severity} />
          </Link>
        ) : null}

        <Dependencies task={task} editable={editable} />
        <Activity task={task} />
      </div>
    </article>
  );
}
