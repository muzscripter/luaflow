'use client';

import { WEBSITE_REQUEST_SOURCE, type WorkSessionDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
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

/**
 * Pure: whether the assistant panel starts folded. A phone-width screen or a game that already has
 * saved funnels starts folded; a fold the person chose themselves wins (see `useFolded`).
 */
export function assistantFoldedByDefault(narrow: boolean, savedFunnels: number): boolean {
  return narrow || savedFunnels > 0;
}

/**
 * The request this browser last sent for a game, so a reload keeps showing its progress.
 * `ready` turns true once storage has been read, so the page can wait instead of flashing the form.
 */
export function useRememberedRequest(storageKey: string) {
  const [state, setState] = useState<{ id: string | null; ready: boolean }>({
    id: null,
    ready: false,
  });
  useEffect(() => {
    let id: string | null = null;
    try {
      id = window.localStorage.getItem(storageKey);
    } catch {
      // non-essential
    }
    setState({ id, ready: true });
  }, [storageKey]);
  const remember = useCallback(
    (next: string | null) => {
      setState({ id: next, ready: true });
      try {
        if (next) window.localStorage.setItem(storageKey, next);
        else window.localStorage.removeItem(storageKey);
      } catch {
        // non-essential
      }
    },
    [storageKey],
  );
  return [state.id, remember, state.ready] as const;
}
