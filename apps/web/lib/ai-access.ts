'use client';

import type { CliAiStatusDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';

/** Same key as the Settings AI toggle, so one request serves both. */
export const aiStatusKey = (orgId: string) => ['orgs', orgId, 'ai-mode'] as const;

/** The studio's AI status: plan, CLI access and whether shipLua-hosted AI runs here. */
export function useAiStatus(orgId: string) {
  return useQuery({
    queryKey: aiStatusKey(orgId),
    queryFn: () => apiFetch<CliAiStatusDto>(`/orgs/${orgId}/ai-mode`),
  });
}

/**
 * Hosted AI is off for this studio (Individual without beta access): the server's reason, or null
 * while loading, on error, or when hosted AI runs. The server refuses the jobs either way.
 */
export function useHostedAiBlocked(orgId: string): string | null {
  const status = useAiStatus(orgId).data;
  if (!status || status.hostedAi.allowed) return null;
  return status.hostedAi.reason ?? 'This plan doesn’t include shipLua-hosted AI.';
}
