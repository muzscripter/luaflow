'use client';

import type {
  CreateGameMemoryRequest,
  GameMemoryDto,
  GameMemoryListDto,
  UpdateGameMemoryRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

const memoryKey = (orgId: string, projectId: string) =>
  ['orgs', orgId, 'game-memory', projectId] as const;
const base = (orgId: string, projectId: string) => `/orgs/${orgId}/projects/${projectId}/memory`;

export function useGameMemory(orgId: string, projectId: string) {
  return useQuery({
    queryKey: memoryKey(orgId, projectId),
    queryFn: () => apiFetch<GameMemoryListDto>(base(orgId, projectId)),
  });
}

export function useGameMemoryMutations(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: memoryKey(orgId, projectId) });
  return {
    add: useMutation({
      mutationFn: (body: CreateGameMemoryRequest) =>
        apiFetch<GameMemoryDto>(base(orgId, projectId), { method: 'POST', body, csrfToken }),
      onSettled,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: UpdateGameMemoryRequest & { id: string }) =>
        apiFetch<GameMemoryDto>(`${base(orgId, projectId)}/${id}`, {
          method: 'PATCH',
          body,
          csrfToken,
        }),
      onSettled,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        apiFetch(`${base(orgId, projectId)}/${id}`, { method: 'DELETE', csrfToken }),
      onSettled,
    }),
  };
}
