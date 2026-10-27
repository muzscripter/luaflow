'use client';

import type {
  WorkLogSettingsDto,
  WorkSessionDto,
  WorkSessionListDto,
  WorkSessionStatusDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, NotebookPen } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { StatusDot, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';

const sessionsKey = (orgId: string, view: View) => ['work-sessions', orgId, view] as const;
const settingsKey = (orgId: string) => ['work-log-settings', orgId] as const;

type View = 'open' | 'archived';

const STATUS_LABEL: Record<WorkSessionStatusDto, string> = {
  active: 'Working',
  paused: 'Paused',
  done: 'Done',
  archived: 'Archived',
};

/**
 * "Always allow": with it on, what an agent logs as left to do becomes tasks without a click.
 * Shown on the work log page and in Settings, AI tools.
 */
export function AutoTasksSetting({ compact = false }: { compact?: boolean }) {
  const { org, csrfToken, can } = useOrg();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: settingsKey(org.id),
    queryFn: () => apiFetch<WorkLogSettingsDto>(`/orgs/${org.id}/work-log/settings`),
  });
  const save = useMutation({
    mutationFn: (autoTasks: boolean) =>
      apiFetch<WorkLogSettingsDto>(`/orgs/${org.id}/work-log/settings`, {
        method: 'PUT',
        body: { autoTasks },
        csrfToken,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(settingsKey(org.id), data);
      void queryClient.invalidateQueries({ queryKey: ['work-sessions', org.id] });
    },
  });
  const mayCreate = can('task.write');
  const checked = save.isPending ? save.variables : (settings.data?.autoTasks ?? false);

  return (
    <div>
      <label
        className={cn(
          'flex items-start gap-3 rounded-md hairline',
          compact ? 'px-3 py-2' : 'px-3 py-2.5',
          mayCreate && settings.data ? 'cursor-pointer hover:bg-surface-2' : 'opacity-60',
        )}
      >
        <input
          type="checkbox"
          checked={checked}
          disabled={!mayCreate || !settings.data || save.isPending}
          onChange={(event) => save.mutate(event.target.checked)}
          className="mt-0.5 size-4 accent-[var(--color-accent)]"
        />
        <span className="min-w-0">
          <span className="block text-sm text-fg">Always allow tasks from my work log</span>
          <span className="block text-xs text-fg-3">
            {mayCreate
              ? 'What your AI tool logs as left to do becomes tasks right away. Off: you click Make tasks. It never edits or closes existing tasks.'
              : 'Your role can’t create tasks, so the work log stays a log.'}
          </span>
        </span>
      </label>
      {save.isError ? <FormError message="The setting was not saved. Try again." /> : null}
    </div>
  );
}

/** The person's own work sessions, written by their AI tools over MCP. */
export function WorkLog() {
  const { org, href } = useOrg();
  const [view, setView] = useState<View>('open');
  const sessions = useQuery({
    queryKey: sessionsKey(org.id, view),
    queryFn: () =>
      apiFetch<WorkSessionListDto>(
        `/orgs/${org.id}/work-sessions${view === 'archived' ? '?status=archived' : ''}`,
      ),
    // Agents write while you watch; keep it fresh without a reload.
    refetchInterval: view === 'open' ? 10_000 : false,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="flex gap-1">
          {(['open', 'archived'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setView(value)}
              className={cn(
                'inline-flex h-7 items-center rounded-md px-2.5 text-xs text-fg-2 transition-colors hover:text-fg',
                view === value ? 'bg-surface-3 text-fg hairline' : 'hover:bg-surface-2',
              )}
            >
              {value === 'open' ? 'Current' : 'Archived'}
            </button>
          ))}
        </div>
      </div>
      <AutoTasksSetting compact />
      <QueryState query={sessions}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState
              icon={NotebookPen}
              title={view === 'open' ? 'No work logged yet' : 'Nothing archived'}
            >
              {view === 'open' ? (
                <>
                  Connect your coding agent in{' '}
                  <Link href={href('/settings#ai-tools')} className="text-fg underline">
                    Settings, AI tools
                  </Link>{' '}
                  with a token that can propose. It logs what you ask it to do here, so you can pick
                  it up later.
                </>
              ) : null}
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {items.map((session) => (
                <SessionCard key={session.id} session={session} />
              ))}
            </ul>
          )
        }
      </QueryState>
    </div>
  );
}

function SessionCard({ session }: { session: WorkSessionDto }) {
  const { org, csrfToken, can, href } = useOrg();
  const queryClient = useQueryClient();
  const [showNotes, setShowNotes] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['work-sessions', org.id] });
  const setStatus = useMutation({
    mutationFn: (status: WorkSessionStatusDto) =>
      apiFetch(`/orgs/${org.id}/work-sessions/${session.id}`, {
        method: 'PATCH',
        body: { status },
        csrfToken,
      }),
    onSettled: refresh,
  });
  const makeTasks = useMutation({
    mutationFn: () =>
      apiFetch<{ created: number }>(`/orgs/${org.id}/work-sessions/${session.id}/tasks`, {
        method: 'POST',
        body: {},
        csrfToken,
      }),
    onSettled: refresh,
  });
  const open = session.remaining.filter((item) => !item.done);
  const untracked = open.filter((item) => !item.taskId);
  const notes = [...session.notes].reverse();
  const latest = notes[0];
  const archived = session.status === 'archived';

  return (
    <li className="rounded-lg bg-surface p-4 hairline">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-medium text-fg">
            <StatusDot tone={session.status === 'active' ? 'ok' : 'idle'} />
            <span className="truncate">{session.title}</span>
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-3">
            <Tag>{STATUS_LABEL[session.status]}</Tag>
            {session.project ? <span>{session.project.name}</span> : null}
            {session.targetUpdate ? <span>for {session.targetUpdate}</span> : null}
            {session.release ? (
              <Link href={href(`/releases/${session.release.id}`)} className="hover:text-fg">
                {session.release.name}
              </Link>
            ) : null}
            <span>
              {session.source},{' '}
              <time
                dateTime={session.lastActivityAt}
                title={formatDateTime(session.lastActivityAt)}
              >
                {timeAgo(session.lastActivityAt)}
              </time>
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {untracked.length > 0 && can('task.write') && !archived ? (
            <Button size="sm" disabled={makeTasks.isPending} onClick={() => makeTasks.mutate()}>
              Make {untracked.length === 1 ? '1 task' : `${untracked.length} tasks`}
            </Button>
          ) : null}
          {archived ? (
            <Button size="sm" variant="ghost" onClick={() => setStatus.mutate('paused')}>
              Bring back
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              disabled={setStatus.isPending}
              onClick={() => setStatus.mutate('archived')}
            >
              Archive
            </Button>
          )}
        </div>
      </div>
      {session.goal ? <p className="mt-3 text-sm text-fg-2">{session.goal}</p> : null}
      {session.remaining.length > 0 ? (
        <div className="mt-3">
          <h4 className="mb-1 text-xs text-fg-3">
            Left to do{open.length ? ` (${open.length})` : ': nothing'}
          </h4>
          <ul className="space-y-1">
            {session.remaining.map((item) => (
              <li key={item.id} className="flex items-start gap-2 text-sm">
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 grid size-4 shrink-0 place-items-center rounded-sm hairline',
                    item.done && 'bg-surface-3',
                  )}
                >
                  {item.done ? <Check className="size-3" /> : null}
                </span>
                <span
                  className={cn(
                    'min-w-0 flex-1',
                    item.done ? 'text-fg-3 line-through' : 'text-fg-2',
                  )}
                >
                  <span className="sr-only">{item.done ? 'Done: ' : 'To do: '}</span>
                  {item.text}
                </span>
                {item.taskNumber !== null ? (
                  <Link
                    href={href(`/tasks?task=${item.taskNumber}`)}
                    className="shrink-0 text-xs text-fg-3 hover:text-fg"
                  >
                    Task #{item.taskNumber}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {latest ? (
        <div className="mt-3 border-t border-line pt-3">
          <ol className="space-y-1.5">
            {(showNotes ? notes : [latest]).map((note, index) => (
              <li key={`${note.at}-${index}`} className="flex gap-3 text-sm">
                <time dateTime={note.at} className="w-16 shrink-0 text-xs text-fg-3">
                  {timeAgo(note.at)}
                </time>
                <span className="min-w-0 text-fg-2">{note.text}</span>
              </li>
            ))}
          </ol>
          {notes.length > 1 ? (
            <Button
              variant="link"
              size="sm"
              className="mt-1 text-xs text-fg-3"
              onClick={() => setShowNotes(!showNotes)}
            >
              {showNotes ? 'Show the latest note' : `Show all ${notes.length} notes`}
            </Button>
          ) : null}
        </div>
      ) : null}
      {makeTasks.isError ? (
        <FormError
          message={
            makeTasks.error instanceof ApiError
              ? makeTasks.error.message
              : 'The tasks were not made. Try again.'
          }
        />
      ) : null}
    </li>
  );
}
