'use client';

import type {
  PlaybookAnswerValueDto,
  PlaybookCheckDto,
  SetPlaybookAnswerRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

const playbookKey = (orgId: string, projectId: string) =>
  ['orgs', orgId, 'playbook', projectId] as const;

export function usePlaybookCheck(orgId: string, projectId: string) {
  return useQuery({
    queryKey: playbookKey(orgId, projectId),
    queryFn: () => apiFetch<PlaybookCheckDto>(`/orgs/${orgId}/projects/${projectId}/playbook`),
  });
}

/** Saves one answer and shows it at once; the server's new check replaces the guess. */
export function useSetPlaybookAnswer(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const key = playbookKey(orgId, projectId);
  return useMutation({
    mutationFn: (body: SetPlaybookAnswerRequest) =>
      apiFetch<PlaybookCheckDto>(`/orgs/${orgId}/projects/${projectId}/playbook/answers`, {
        method: 'PUT',
        body,
        csrfToken,
      }),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PlaybookCheckDto>(key);
      if (previous) {
        const answers: Record<string, PlaybookAnswerValueDto> = { ...previous.answers };
        if (body.answer === null) delete answers[body.itemId];
        else answers[body.itemId] = body.answer;
        queryClient.setQueryData(key, { ...previous, answers });
      }
      return { previous };
    },
    onError: (_error, _body, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
}

/** Dismisses the AI's suggested answer for one question; the question stays open. */
export function useDismissPlaybookSuggestion(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      apiFetch<PlaybookCheckDto>(
        `/orgs/${orgId}/projects/${projectId}/playbook/suggestions/${itemId}`,
        { method: 'DELETE', csrfToken },
      ),
    onSuccess: (data) => queryClient.setQueryData(playbookKey(orgId, projectId), data),
  });
}
