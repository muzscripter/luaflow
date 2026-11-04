'use client';

import type {
  AgentActivityDto,
  AgentBoardDto,
  PostBoardItemRequest,
  TickPlanStepRequest,
  AgentTeamDto,
  CreateStarterAgentRequest,
  CreateTeamAgentRequest,
  OpenAgentChatResponse,
  UpdateTeamAgentRequest,
} from '@luaflow/contracts';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import { agentKeys } from './agents';

export const teamKey = (orgId: string) => ['orgs', orgId, 'agent-team'] as const;

export function useAgentTeam(orgId: string) {
  return useQuery({
    queryKey: teamKey(orgId),
    queryFn: () => apiFetch<AgentTeamDto>(`/orgs/${orgId}/agent-team`),
    // Keep previews live while any Agent is writing (Agents wake each other up).
    refetchInterval: (query) =>
      query.state.data?.agents.some((agent) => agent.working) ? 2500 : 15000,
  });
}

/** A game's shared board and Brain's newest Today / Tomorrow plan. */
export function useAgentBoard(orgId: string, projectId: string | null) {
  return useQuery({
    queryKey: [...teamKey(orgId), 'board', projectId] as const,
    queryFn: () => apiFetch<AgentBoardDto>(`/orgs/${orgId}/agent-team/board/${projectId}`),
    enabled: projectId !== null,
    refetchInterval: 30000,
  });
}

/** One Agent's activity: runs, tools it used, board posts and messages with other Agents. */
export function useAgentActivity(orgId: string, agentId: string | null) {
  return useQuery({
    queryKey: [...teamKey(orgId), 'activity', agentId] as const,
    queryFn: () =>
      apiFetch<AgentActivityDto>(`/orgs/${orgId}/agent-team/agents/${agentId}/activity`),
    enabled: agentId !== null,
    refetchInterval: 20000,
  });
}

/** Boards for several games at once (Home's Morning brief). Failed reads count as no board. */
export function useAgentBoards(orgId: string, projectIds: readonly string[], enabled: boolean) {
  const results = useQueries({
    queries: projectIds.map((projectId) => ({
      queryKey: [...teamKey(orgId), 'board', projectId] as const,
      queryFn: () => apiFetch<AgentBoardDto>(`/orgs/${orgId}/agent-team/board/${projectId}`),
      enabled,
      refetchInterval: 60000,
      retry: false,
    })),
  });
  return {
    byProject: new Map(
      results.flatMap((r, i) =>
        r.data && projectIds[i] ? [[projectIds[i], r.data] as const] : [],
      ),
    ),
    pending: enabled && results.some((r) => r.isPending),
  };
}

export function useAgentTeamMutations(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: teamKey(orgId) });
    void queryClient.invalidateQueries({ queryKey: agentKeys.all(orgId) });
  };
  const base = `/orgs/${orgId}/agent-team`;
  return {
    create: useMutation({
      mutationFn: (body: CreateTeamAgentRequest) =>
        apiFetch<{ id: string }>(`${base}/agents`, { method: 'POST', body, csrfToken }),
      onSettled: refresh,
    }),
    createStarter: useMutation({
      mutationFn: (body: CreateStarterAgentRequest) =>
        apiFetch<{ id: string; created: boolean }>(`${base}/starter`, {
          method: 'POST',
          body,
          csrfToken,
        }),
      onSettled: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: UpdateTeamAgentRequest }) =>
        apiFetch<void>(`${base}/agents/${id}`, { method: 'PATCH', body: patch, csrfToken }),
      onSettled: refresh,
    }),
    openChat: useMutation({
      mutationFn: (agentId: string) =>
        apiFetch<OpenAgentChatResponse>(`${base}/agents/${agentId}/chat`, {
          method: 'POST',
          body: {},
          csrfToken,
        }),
      onSettled: refresh,
    }),
    postBoard: useMutation({
      mutationFn: ({ projectId, body }: { projectId: string; body: PostBoardItemRequest }) =>
        apiFetch<{ id: string | null }>(`${base}/board/${projectId}/items`, {
          method: 'POST',
          body,
          csrfToken,
        }),
      onSettled: refresh,
    }),
    tickStep: useMutation({
      mutationFn: ({ projectId, body }: { projectId: string; body: TickPlanStepRequest }) =>
        apiFetch<void>(`${base}/board/${projectId}/plan/tick`, { method: 'POST', body, csrfToken }),
      onSettled: refresh,
    }),
    pauseGame: useMutation({
      mutationFn: ({ projectId, paused }: { projectId: string; paused: boolean }) =>
        apiFetch<{ changed: number }>(`${base}/board/${projectId}/pause`, {
          method: 'POST',
          body: { paused },
          csrfToken,
        }),
      onSettled: refresh,
    }),
    runNow: useMutation({
      mutationFn: (agentId: string) =>
        apiFetch<unknown>(`/orgs/${orgId}/agents/${agentId}/runs`, { method: 'POST', csrfToken }),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (agentId: string) =>
        apiFetch<void>(`/orgs/${orgId}/agents/${agentId}`, { method: 'DELETE', csrfToken }),
      onSettled: refresh,
    }),
    stopAll: useMutation({
      mutationFn: () => apiFetch<void>(`${base}/stop`, { method: 'POST', body: {}, csrfToken }),
      onSettled: refresh,
    }),
    resumeAll: useMutation({
      mutationFn: () => apiFetch<void>(`${base}/resume`, { method: 'POST', body: {}, csrfToken }),
      onSettled: refresh,
    }),
  };
}

export { MAX_PANES, parsePanes, withPane } from './agent-panes';
