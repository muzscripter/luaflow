'use client';

import type { TaskDetailDto, TaskDraftDto, TaskDraftListDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import { Confirmation } from '@/components/ai/confirmation';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from '@/lib/api';
import { plural, timeAgo } from '@/lib/format';
import { eventWindow } from '@/lib/liveops';
import { PRIORITY_LABEL, STATUS_LABEL, formatDay, workKeys } from '@/lib/work';
import { PriorityIcon } from './icons';
import { useWorkLookups } from './task-parts';

export const draftsKey = (orgId: string) => ['orgs', orgId, 'work', 'drafts'] as const;

export function useTaskDrafts(orgId: string) {
  return useQuery({
    queryKey: draftsKey(orgId),
    queryFn: async () => (await apiFetch<TaskDraftListDto>(`/orgs/${orgId}/task-drafts`)).items,
  });
}

/**
 * Proposals from Claude Code, Codex, Cursor or a ShipLua agent. Nothing reaches the board until
 * someone who can write tasks accepts it. Text here came from an AI tool, so it is shown as
 * plain text only. Dismissing hides the proposal at once and only tells the server when the
 * Undo toast closes; `onChanged` lets the caller refresh whatever list it came from.
 */
export function DraftList({
  items,
  onAccepted,
  onChanged,
}: {
  items: TaskDraftDto[];
  onAccepted?: (number: number) => void;
  onChanged?: () => void;
}) {
  const { org, can, csrfToken, href } = useOrg();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const canDecide = (draft: TaskDraftDto) =>
    can('task.write') &&
    (draft.kind !== 'RELEASE_PLAN' || can('release.manage')) &&
    (draft.kind !== 'EVENT_PLAN' || can('liveops.manage'));
  const refresh = () => {
    onChanged?.();
    return queryClient.invalidateQueries({ queryKey: workKeys.all(org.id) });
  };
  const fail = (caught: unknown) =>
    setError(caught instanceof ApiError ? caught.message : 'That did not work. Try again.');

  const accept = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ draft: TaskDraftDto; task: TaskDetailDto | null }>(
        `/orgs/${org.id}/task-drafts/${id}/accept`,
        { method: 'POST', body: {}, csrfToken },
      ),
    onSuccess: ({ draft, task }) => {
      setError(null);
      if (task && draft.kind === 'TASK') onAccepted?.(task.number);
      if (draft.created) {
        toast({
          title: draft.created.type === 'release' ? 'Release created' : 'Event created',
          description: draft.created.name,
        });
      }
    },
    onError: fail,
    onSettled: refresh,
  });
  const dismiss = (draft: TaskDraftDto) => {
    setHidden((ids) => [...ids, draft.id]);
    toast({
      title: 'Proposal dismissed',
      description: draft.title,
      undo: () => setHidden((ids) => ids.filter((id) => id !== draft.id)),
      commit: () => {
        apiFetch(`/orgs/${org.id}/task-drafts/${draft.id}/dismiss`, { method: 'POST', csrfToken })
          .then(() => setError(null), fail)
          .finally(() => void refresh());
      },
    });
  };

  const visible = items.filter((draft) => !hidden.includes(draft.id));
  return (
    <>
      <FormError message={error} />
      <ul className="space-y-2">
        {visible.map((draft) => {
          const busy = accept.isPending && accept.variables === draft.id;
          const decided = draft.status !== 'PENDING';
          const createdHref = draft.created
            ? href(
                draft.created.type === 'release'
                  ? `/releases/${draft.created.id}`
                  : `/liveops/${draft.created.id}`,
              )
            : null;
          return (
            <li key={draft.id}>
              <Confirmation
                requester={`${draft.source} ${ASKS[draft.kind]} for ${draft.proposedBy.displayName}, ${timeAgo(draft.createdAt)}`}
                title={
                  <span className="flex items-start gap-2">
                    {draft.kind === 'TASK' ? (
                      <PriorityIcon priority={draft.priority} title className="mt-0.5 shrink-0" />
                    ) : null}
                    <span className="min-w-0">{draft.title}</span>
                  </span>
                }
                actions={
                  decided ? (
                    <span className="text-xs text-fg-3">
                      {draft.status === 'ACCEPTED' ? (
                        draft.created && createdHref ? (
                          <>
                            Accepted.{' '}
                            <Link
                              href={createdHref}
                              className="text-fg-2 underline-offset-2 hover:underline"
                            >
                              Open {draft.created.name}
                            </Link>
                          </>
                        ) : (
                          `Accepted${draft.taskNumber ? ` as task #${draft.taskNumber}` : ''}`
                        )
                      ) : (
                        'Dismissed'
                      )}
                    </span>
                  ) : canDecide(draft) ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => accept.mutate(draft.id)}
                      >
                        {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                        {ACCEPT_LABEL[draft.kind]}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => dismiss(draft)}
                      >
                        Dismiss
                      </Button>
                    </>
                  ) : draft.kind === 'RELEASE_PLAN' || draft.kind === 'EVENT_PLAN' ? (
                    <span className="text-xs text-fg-3">
                      {draft.kind === 'RELEASE_PLAN'
                        ? 'Someone who manages releases decides on this.'
                        : 'Someone who manages LiveOps decides on this.'}
                    </span>
                  ) : null
                }
              >
                <DraftBody draft={draft} />
              </Confirmation>
            </li>
          );
        })}
      </ul>
    </>
  );
}

const ASKS: Record<TaskDraftDto['kind'], string> = {
  TASK: 'wants to add a task',
  TASK_UPDATE: 'wants to change a task',
  RELEASE_PLAN: 'proposes a release plan',
  EVENT_PLAN: 'proposes a LiveOps event plan',
};

const ACCEPT_LABEL: Record<TaskDraftDto['kind'], string> = {
  TASK: 'Accept',
  TASK_UPDATE: 'Apply change',
  RELEASE_PLAN: 'Create release',
  EVENT_PLAN: 'Create event',
};

/** What accepting would do, in plain text. Everything here came from an AI tool. */
function DraftBody({ draft }: { draft: TaskDraftDto }) {
  const lookups = useWorkLookups();
  const payload = draft.payload;
  if (!payload) {
    return (
      <>
        {draft.description ? (
          <p className="line-clamp-2 text-xs whitespace-pre-line text-fg-2">{draft.description}</p>
        ) : null}
        <Links draft={draft} />
      </>
    );
  }
  if (payload.kind === 'TASK_UPDATE') {
    const c = payload.changes;
    const rows: [string, string][] = [];
    if (c.status) rows.push(['Status', STATUS_LABEL[c.status]]);
    if (c.priority) rows.push(['Priority', PRIORITY_LABEL[c.priority]]);
    if (c.assigneeId !== undefined)
      rows.push([
        'Assignee',
        c.assigneeId
          ? (lookups.members.find((m) => m.userId === c.assigneeId)?.displayName ?? 'A member')
          : 'No one',
      ]);
    if (c.dueDate !== undefined) rows.push(['Due date', c.dueDate ? formatDay(c.dueDate) : 'None']);
    if (c.releaseId !== undefined)
      rows.push(['Release', lookups.releaseName(c.releaseId ?? null) ?? 'None']);
    if (c.eventId !== undefined)
      rows.push(['Event', lookups.eventName(c.eventId ?? null) ?? 'None']);
    return (
      <>
        <p className="text-xs whitespace-pre-line text-fg-2">{payload.reason}</p>
        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {rows.map(([label, value]) => (
            <Fragment key={label}>
              <dt className="text-fg-3">{label}</dt>
              <dd className="text-fg">{value}</dd>
            </Fragment>
          ))}
        </dl>
      </>
    );
  }
  const plan = payload.plan;
  const when =
    payload.kind === 'RELEASE_PLAN'
      ? payload.plan.targetDate
        ? `Target ${formatDay(payload.plan.targetDate)}`
        : 'No target date'
      : eventWindow(payload.plan);
  return (
    <>
      <p className="text-xs text-fg-3">
        {when}
        {', '}
        {plural(plan.tasks.length, 'task')}
      </p>
      {plan.description ? (
        <p className="mt-1 line-clamp-3 text-xs whitespace-pre-line text-fg-2">
          {plan.description}
        </p>
      ) : null}
      {plan.tasks.length > 0 ? (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-fg-2">
          {plan.tasks.slice(0, 8).map((task, index) => (
            <li key={index}>{task.title}</li>
          ))}
          {plan.tasks.length > 8 ? (
            <li className="list-none text-fg-3">and {plan.tasks.length - 8} more</li>
          ) : null}
        </ul>
      ) : null}
      {payload.kind === 'EVENT_PLAN' && payload.plan.promotionPlan ? (
        <p className="mt-1.5 line-clamp-2 text-xs text-fg-3">
          Promotion: {payload.plan.promotionPlan}
        </p>
      ) : null}
      <Links draft={draft} />
    </>
  );
}

function Links({ draft }: { draft: TaskDraftDto }) {
  if (!draft.project && !draft.release && !draft.event) return null;
  return (
    <p className="mt-1.5 flex flex-wrap gap-1">
      {draft.project ? <Tag>{draft.project.name}</Tag> : null}
      {draft.release && draft.kind === 'TASK' ? <Tag>{draft.release.name}</Tag> : null}
      {draft.event && draft.kind === 'TASK' ? <Tag>{draft.event.name}</Tag> : null}
    </p>
  );
}

/** The proposals waiting on the Tasks page. Hidden when there are none. */
export function TaskDrafts({ onAccepted }: { onAccepted?: (number: number) => void }) {
  const { org, can } = useOrg();
  const drafts = useTaskDrafts(org.id);
  const items = drafts.data ?? [];
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="drafts-heading" className="rounded-lg bg-surface p-4 hairline">
      <h2 id="drafts-heading" className="flex items-center gap-2 text-sm font-semibold text-fg">
        <Sparkles aria-hidden className="size-3.5 text-fg-3" />
        Proposed by AI
        <span className="text-fg-3 tabular-nums">{items.length}</span>
      </h2>
      <p className="mt-0.5 mb-3 text-xs text-fg-3">
        {can('task.write')
          ? 'Accept a proposal to add it to the board as your work, or dismiss it.'
          : 'Someone who can create tasks decides on these.'}
      </p>
      <DraftList items={items} onAccepted={onAccepted} />
    </section>
  );
}
