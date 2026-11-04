'use client';

import type { CreateGameGoalRequest, GameGoalDto, GameGoalListDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

const goalsKey = (orgId: string, projectId: string) =>
  ['orgs', orgId, 'game-goals', projectId] as const;
const base = (orgId: string, projectId: string) => `/orgs/${orgId}/projects/${projectId}/goals`;

export function useGameGoals(orgId: string, projectId: string, enabled = true) {
  return useQuery({
    queryKey: goalsKey(orgId, projectId),
    queryFn: () => apiFetch<GameGoalListDto>(base(orgId, projectId)),
    enabled,
  });
}

export function useGameGoalMutations(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: goalsKey(orgId, projectId) });
  return {
    add: useMutation({
      mutationFn: (body: CreateGameGoalRequest) =>
        apiFetch<GameGoalDto>(base(orgId, projectId), { method: 'POST', body, csrfToken }),
      onSettled,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        apiFetch(`${base(orgId, projectId)}/${id}`, { method: 'DELETE', csrfToken }),
      onSettled,
    }),
  };
}
