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

/** shipLua records a call at most every few minutes, so "online" allows for that. */
export const ONLINE_MS = 10 * 60_000;

export interface OnlineTools {
  /** Signed in to this experience; the plugin checks in about every 20 s while its panel is open. */
  plugin: StudioTokenDto | null;
  /** Drafting tokens (shipLua CLI, MCP tools): only these can keep the work log a request lives in. */
  tools: AgentTokenDto[];
}

/** Pure: the member's tools that called shipLua in the last few minutes, so are running now. */
export function pickOnline(
  agentTokens: readonly AgentTokenDto[],
  studioTokens: readonly StudioTokenDto[],
  projectId: string,
  now: number = Date.now(),
): OnlineTools {
  const live = (iso: string | null) => iso !== null && now - Date.parse(iso) < ONLINE_MS;
  return {
    plugin:
      studioTokens.find((t) => t.isMine && t.project.id === projectId && live(t.lastUsedAt)) ??
      null,
    tools: agentTokens.filter(
      (t) =>
        t.status === 'ACTIVE' &&
        t.scope === 'DRAFT' &&
        Date.parse(t.expiresAt) > now &&
        live(t.lastUsedAt),
    ),
  };
}

/** Pure: only the Studio plugin is running, and it does not read funnel requests yet. */
export function isPluginOnly(online: OnlineTools): boolean {
  return online.plugin !== null && online.tools.length === 0;
}

/**
 * The member's MCP / CLI tokens and Studio plugin sign-ins. Shares query keys with Settings › AI
 * tools and the Studio sessions panel, so both stay in sync. `refetchMs` keeps it fresh.
 */
function useAiTokens(orgId: string, refetchMs?: number) {
  const refetchInterval = refetchMs ?? false;
  const agent = useQuery({
    queryKey: ['orgs', orgId, 'agent-tokens'],
    queryFn: () => apiFetch<{ items: AgentTokenDto[] }>(`/orgs/${orgId}/agent-tokens`),
    refetchInterval,
  });
  const studio = useQuery({
    queryKey: ['orgs', orgId, 'studio'],
    queryFn: async () =>
      (await apiFetch<{ items: StudioTokenDto[] }>(`/orgs/${orgId}/studio/tokens`)).items,
    refetchInterval,
  });
  return {
    pending: agent.isPending || studio.isPending,
    agentTokens: agent.data?.items ?? [],
    studioTokens: studio.data ?? [],
  };
}

/** The member's connected AI tools: used within the last 30 days. */
export function useAiConnection(orgId: string, projectId: string) {
  const { pending, agentTokens, studioTokens } = useAiTokens(orgId);
  return { pending, connection: pickConnection(agentTokens, studioTokens, projectId) };
}

/** Which of the member's tools are running right now; checks again every 30 s. */
export function useOnlineTools(orgId: string, projectId: string) {
  const { pending, agentTokens, studioTokens } = useAiTokens(orgId, 30_000);
  return { pending, online: pickOnline(agentTokens, studioTokens, projectId) };
}
