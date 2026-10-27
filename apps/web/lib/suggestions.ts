'use client';

import type { AiSuggestionDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';
import { localToday } from './work';

/**
 * Suggested questions from fixed checks over stored data: a season with nothing planned, a
 * metric that moved after a release, a campaign running while crashes are up. Empty for members
 * who cannot read analytics.
 */
export function useAiSuggestions(orgId: string, projectId: string | undefined, enabled = true) {
  const today = localToday();
  return useQuery({
    queryKey: ['orgs', orgId, 'insights', 'suggestions', projectId ?? '', today],
    queryFn: async () =>
      (
        await apiFetch<{ items: AiSuggestionDto[] }>(
          `/orgs/${orgId}/insights/suggestions?today=${today}${projectId ? `&projectId=${projectId}` : ''}`,
        )
      ).items,
    enabled,
    staleTime: 5 * 60_000,
  });
}
