'use client';

import type { ExperienceCandidateDto, ProjectDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import { keys } from './queries';

const candidateKey = (orgId: string) => ['orgs', orgId, 'experience-candidates'] as const;

/**
 * Experiences Studio or an AI tool noticed and nobody has added or dismissed yet. Polls quickly
 * while a setup screen waits for Studio, and slowly otherwise.
 */
export function usePendingCandidates(orgId: string, waiting: boolean) {
  return useQuery({
    queryKey: candidateKey(orgId),
    queryFn: async () =>
      (
        await apiFetch<{ items: ExperienceCandidateDto[] }>(
          `/orgs/${orgId}/experience-candidates?status=pending`,
        )
      ).items,
    refetchInterval: waiting ? 2500 : 30_000,
  });
}

export function useCandidateActions(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const settle = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: candidateKey(orgId) }),
      queryClient.invalidateQueries({ queryKey: keys.projects(orgId) }),
    ]);
  const accept = useMutation({
    mutationFn: async (id: string) =>
      (
        await apiFetch<{ project: ProjectDto }>(
          `/orgs/${orgId}/experience-candidates/${id}/accept`,
          { method: 'POST', csrfToken },
        )
      ).project,
    onSettled: settle,
  });
  const dismiss = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/orgs/${orgId}/experience-candidates/${id}/dismiss`, {
        method: 'POST',
        csrfToken,
      }),
    onSettled: settle,
  });
  return { accept, dismiss };
}
