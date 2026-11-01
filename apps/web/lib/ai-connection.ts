'use client';

import type { AgentTokenDto, StudioTokenDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';

/** A tool that called shipLua within this long counts as connected. */
const RECENT_MS = 30 * 86_400_000;

export interface AiConnection {
  /** The member's Studio plugin is signed in to this experience (or any, when no project). */
  plugin: StudioTokenDto | null;
  /** An MCP / CLI token of the member's that has been used recently. */
  tool: AgentTokenDto | null;
}

/** Pure: which of the member's tools can place tracking code for them. */
export function pickConnection(
  agentTokens: readonly AgentTokenDto[],
  studioTokens: readonly StudioTokenDto[],
  projectId: string,
  now: number = Date.now(),
): AiConnection {
  const recent = (iso: string | null) => iso !== null && now - Date.parse(iso) < RECENT_MS;
  const plugin =
    studioTokens.find((t) => t.isMine && t.project.id === projectId && recent(t.lastUsedAt)) ??
    null;
  const tool =
    agentTokens.find(
      (t) => t.status === 'ACTIVE' && Date.parse(t.expiresAt) > now && recent(t.lastUsedAt),
    ) ?? null;
  return { plugin, tool };
}

/**
 * The member's connected AI tools (MCP / CLI tokens and Studio plugin sign-ins). Shares query
 * keys with Settings › AI tools and the Studio sessions panel, so both stay in sync.
 */
export function useAiConnection(orgId: string, projectId: string) {
  const agent = useQuery({
    queryKey: ['orgs', orgId, 'agent-tokens'],
    queryFn: () => apiFetch<{ items: AgentTokenDto[] }>(`/orgs/${orgId}/agent-tokens`),
  });
  const studio = useQuery({
    queryKey: ['orgs', orgId, 'studio'],
    queryFn: async () =>
      (await apiFetch<{ items: StudioTokenDto[] }>(`/orgs/${orgId}/studio/tokens`)).items,
  });
  const pending = agent.isPending || studio.isPending;
  return {
    pending,
    connection: pickConnection(agent.data?.items ?? [], studio.data ?? [], projectId),
  };
}
