'use client';

import type { TaskDetailDto, TaskDraftDto, TaskDraftListDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Confirmation } from '@/components/ai/confirmation';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { workKeys } from '@/lib/work';
import { PriorityIcon } from './icons';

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
  const { org, can, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const canDecide = can('task.write');
  const refresh = () => {
    onChanged?.();
    return queryClient.invalidateQueries({ queryKey: workKeys.all(org.id) });
  };
  const fail = (caught: unknown) =>
    setError(caught instanceof ApiError ? caught.message : 'That did not work. Try again.');

  const accept = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ task: TaskDetailDto }>(`/orgs/${org.id}/task-drafts/${id}/accept`, {
        method: 'POST',
        body: {},
        csrfToken,
      }),
    onSuccess: ({ task }) => {
      setError(null);
      onAccepted?.(task.number);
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
          return (
            <li key={draft.id}>
              <Confirmation
                requester={`${draft.source} wants to add a task for ${draft.proposedBy.displayName}, ${timeAgo(draft.createdAt)}`}
                title={
                  <span className="flex items-start gap-2">
                    <PriorityIcon priority={draft.priority} title className="mt-0.5 shrink-0" />
                    <span className="min-w-0">{draft.title}</span>
                  </span>
                }
                actions={
                  decided ? (
                    <span className="text-xs text-fg-3">
                      {draft.status === 'ACCEPTED'
                        ? `Accepted${draft.taskNumber ? ` as task #${draft.taskNumber}` : ''}`
                        : 'Dismissed'}
                    </span>
                  ) : canDecide ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => accept.mutate(draft.id)}
                      >
                        {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                        Accept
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
                  ) : null
                }
              >
                {draft.description ? (
                  <p className="line-clamp-2 text-xs whitespace-pre-line text-fg-2">
                    {draft.description}
                  </p>
                ) : null}
                {draft.project || draft.release ? (
                  <p className="mt-1.5 flex flex-wrap gap-1">
                    {draft.project ? <Tag>{draft.project.name}</Tag> : null}
                    {draft.release ? <Tag>{draft.release.name}</Tag> : null}
                  </p>
                ) : null}
              </Confirmation>
            </li>
          );
        })}
      </ul>
    </>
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
          ? 'Accept a proposal to add it to the board as your task, or dismiss it.'
          : 'Someone who can create tasks decides on these.'}
      </p>
      <DraftList items={items} onAccepted={onAccepted} />
    </section>
  );
}
