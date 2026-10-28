'use client';

import type {
  AgentDto,
  AgentRunDetailDto,
  AgentRunDto,
  AgentRunListQuery,
  AgentRunStatusDto,
  AskStudioRequest,
  CreateAgentRequest,
  UpdateAgentRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from './api';

export const agentKeys = {
  all: (orgId: string) => ['orgs', orgId, 'agents'] as const,
  list: (orgId: string) => ['orgs', orgId, 'agents', 'list'] as const,
  runs: (orgId: string, filter: string) => ['orgs', orgId, 'agents', 'runs', filter] as const,
  run: (orgId: string, runId: string) => ['orgs', orgId, 'agents', 'run', runId] as const,
};

export const isActiveRun = (status: AgentRunStatusDto | undefined) =>
  status === 'QUEUED' || status === 'RUNNING';

export interface AgentListResponse {
  items: AgentDto[];
  /** What this server can do: "off" means no model is configured. */
  provider: 'anthropic' | 'mock' | 'off';
  model: string | null;
  /** Studio AI run budget today; same cap the worker enforces. */
  usage?: { runsToday: number; runsPerDay: number };
}

export function useAgents(orgId: string) {
  return useQuery({
    queryKey: agentKeys.list(orgId),
    queryFn: () => apiFetch<AgentListResponse>(`/orgs/${orgId}/agents`),
  });
}

export function useAgentRuns(orgId: string, filter: AgentRunListQuery = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return useQuery({
    queryKey: agentKeys.runs(orgId, query),
    queryFn: async () =>
      (
        await apiFetch<{ items: AgentRunDto[] }>(
          `/orgs/${orgId}/agent-runs${query ? `?${query}` : ''}`,
        )
      ).items,
    // Keep the list live while any run is still working.
    refetchInterval: (q) => (q.state.data?.some((run) => isActiveRun(run.status)) ? 3000 : false),
  });
}

export function useAgentRun(orgId: string, runId: string | undefined) {
  return useQuery({
    queryKey: agentKeys.run(orgId, runId ?? ''),
    queryFn: async () =>
      (await apiFetch<{ run: AgentRunDetailDto }>(`/orgs/${orgId}/agent-runs/${runId}`)).run,
    enabled: Boolean(runId),
    refetchInterval: (q) => (isActiveRun(q.state.data?.status) ? 1500 : false),
  });
}

export function useAgentMutations(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: agentKeys.all(orgId) });
  return {
    createAgent: useMutation({
      mutationFn: (body: CreateAgentRequest) =>
        apiFetch<{ agent: AgentDto }>(`/orgs/${orgId}/agents`, { method: 'POST', body, csrfToken }),
      onSettled: refresh,
    }),
    updateAgent: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: UpdateAgentRequest }) =>
        apiFetch<{ agent: AgentDto }>(`/orgs/${orgId}/agents/${id}`, {
          method: 'PATCH',
          body: patch,
          csrfToken,
        }),
      onSettled: refresh,
    }),
    runNow: useMutation({
      mutationFn: (id: string) =>
        apiFetch<{ run: AgentRunDto }>(`/orgs/${orgId}/agents/${id}/runs`, {
          method: 'POST',
          csrfToken,
        }),
      onSettled: refresh,
    }),
    ask: useMutation({
      mutationFn: (body: AskStudioRequest) =>
        apiFetch<{ run: AgentRunDto }>(`/orgs/${orgId}/agent-runs`, {
          method: 'POST',
          body,
          csrfToken,
        }),
      onSettled: refresh,
    }),
  };
}

/** Deleting hides the agent at once and only tells the server when the Undo toast closes. */
export function useDeleteAgentWithUndo(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const refresh = () => queryClient.invalidateQueries({ queryKey: agentKeys.all(orgId) });
  return (agent: Pick<AgentDto, 'id' | 'name'>) => {
    queryClient.setQueryData<AgentListResponse>(agentKeys.list(orgId), (data) =>
      data ? { ...data, items: data.items.filter((item) => item.id !== agent.id) } : data,
    );
    toast({
      title: `Deleted ${agent.name}`,
      description: 'Its past runs stay in the history.',
      undo: () => void refresh(),
      commit: () => {
        apiFetch<void>(`/orgs/${orgId}/agents/${agent.id}`, { method: 'DELETE', csrfToken })
          .catch((error: unknown) => {
            toast({
              title: `${agent.name} was not deleted`,
              description: error instanceof ApiError ? error.message : 'Try again.',
            });
          })
          .finally(() => void refresh());
      },
    });
  };
}
