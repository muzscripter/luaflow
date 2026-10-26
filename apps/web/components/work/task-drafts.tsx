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
 * Tasks that Claude Code, Codex or Cursor proposed through the MCP server. Nothing reaches the board
 * until someone who can write tasks accepts it. Text here came from an AI tool, so it is shown as
 * plain text only.
 */
export function TaskDrafts({ onAccepted }: { onAccepted?: (number: number) => void }) {
  const { org, can, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const toast = useToast();
  const drafts = useTaskDrafts(org.id);
  const [error, setError] = useState<string | null>(null);
  const canDecide = can('task.write');
  const refresh = () => queryClient.invalidateQueries({ queryKey: workKeys.all(org.id) });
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
  // Dismissing hides the proposal at once and only tells the server when the Undo toast closes.
  const dismiss = (draft: TaskDraftDto) => {
    queryClient.setQueryData<TaskDraftDto[]>(draftsKey(org.id), (items) =>
      items?.filter((item) => item.id !== draft.id),
    );
    toast({
      title: 'Proposal dismissed',
      description: draft.title,
      undo: () => void refresh(),
      commit: () => {
        apiFetch(`/orgs/${org.id}/task-drafts/${draft.id}/dismiss`, { method: 'POST', csrfToken })
          .then(() => setError(null), fail)
          .finally(() => void refresh());
      },
    });
  };

  const items = drafts.data ?? [];
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="drafts-heading" className="rounded-lg bg-surface p-4 hairline">
      <h2 id="drafts-heading" className="flex items-center gap-2 text-sm font-semibold text-fg">
        <Sparkles aria-hidden className="size-3.5 text-fg-3" />
        Proposed by AI tools
        <span className="text-fg-3 tabular-nums">{items.length}</span>
      </h2>
      <p className="mt-0.5 text-xs text-fg-3">
        {canDecide
          ? 'Accept a proposal to add it to the board as your task, or dismiss it.'
          : 'Someone who can create tasks decides on these.'}
      </p>
      <FormError message={error} />
      <ul className="mt-3 space-y-2">
        {items.map((draft) => {
          const busy = accept.isPending && accept.variables === draft.id;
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
                  canDecide ? (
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
    </section>
  );
}
