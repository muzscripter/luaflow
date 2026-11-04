'use client';

import { WEBSITE_REQUEST_SOURCE, type WorkSessionDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError, apiFetch } from './api';

export type RequestStage = 'waiting' | 'working' | 'done' | 'stopped';

/**
 * Pure: where a funnel request sent to the person's AI tool stands. It waits until the tool
 * writes to it (the source becomes the tool's name, or a note arrives).
 */
export function requestStage(
  session: Pick<WorkSessionDto, 'status' | 'source' | 'notes'>,
): RequestStage {
  if (session.status === 'done') return 'done';
  if (session.status === 'archived' || session.status === 'paused') return 'stopped';
  return session.source === WEBSITE_REQUEST_SOURCE && session.notes.length === 0
    ? 'waiting'
    : 'working';
}

/** Polls while the tool may still write; stops once the request is done or stopped. */
const POLL_MS = 3_000;

export function useWorkSession(orgId: string, sessionId: string | null) {
  return useQuery({
    queryKey: ['work-sessions', orgId, 'one', sessionId],
    queryFn: async () =>
      (await apiFetch<{ session: WorkSessionDto }>(`/orgs/${orgId}/work-sessions/${sessionId}`))
        .session,
    enabled: sessionId !== null,
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
    refetchInterval: (query) => {
      const session = query.state.data;
      if (!session) return POLL_MS;
      const stage = requestStage(session);
      return stage === 'waiting' || stage === 'working' ? POLL_MS : false;
    },
  });
}

export function useSendFunnelRequest(orgId: string, csrfToken: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { projectId: string; description: string }) =>
      (
        await apiFetch<{ session: WorkSessionDto }>(
          `/orgs/${orgId}/work-sessions/funnel-requests`,
          { method: 'POST', body, csrfToken },
        )
      ).session,
    onSuccess: (session) => {
      queryClient.setQueryData(['work-sessions', orgId, 'one', session.id], session);
      void queryClient.invalidateQueries({ queryKey: ['work-sessions', orgId] });
    },
  });
}

export function useCancelRequest(orgId: string, csrfToken: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: string) =>
      (
        await apiFetch<{ session: WorkSessionDto }>(`/orgs/${orgId}/work-sessions/${sessionId}`, {
          method: 'PATCH',
          body: { status: 'archived' },
          csrfToken,
        })
      ).session,
    onSuccess: (session) => {
      queryClient.setQueryData(['work-sessions', orgId, 'one', session.id], session);
    },
  });
}

/** The request this browser last sent for a game, so a reload keeps showing its progress. */
export function useRememberedRequest(storageKey: string) {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    try {
      setId(window.localStorage.getItem(storageKey));
    } catch {
      // non-essential
    }
  }, [storageKey]);
  const remember = (next: string | null) => {
    setId(next);
    try {
      if (next) window.localStorage.setItem(storageKey, next);
      else window.localStorage.removeItem(storageKey);
    } catch {
      // non-essential
    }
  };
  return [id, remember] as const;
}
