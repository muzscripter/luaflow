'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiUrl } from './api';

type Source = Pick<EventSource, 'addEventListener' | 'close'>;
type SourceFactory = (url: string) => Source;

const browserSource: SourceFactory = (url) => new EventSource(url, { withCredentials: true });

/**
 * Listens to the game's live stream (a Studio check finished, SDK events arrived, a funnel or
 * test was saved from Studio) and calls `onUpdate` for each. The browser reconnects by itself.
 */
export function subscribeLive(
  orgId: string,
  projectId: string,
  onUpdate: () => void,
  open: SourceFactory = browserSource,
): () => void {
  const source = open(apiUrl(`/orgs/${orgId}/projects/${projectId}/live`));
  source.addEventListener('update', onUpdate);
  return () => source.close();
}

/** Refetches everything shown for this game when something changes, so no reload is needed. */
export function useLiveSync(orgId: string, projectId: string): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (typeof EventSource === 'undefined') return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Bursts (several SDK batches) refetch once.
    const refresh = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void queryClient.invalidateQueries({ queryKey: ['orgs', orgId, 'projects', projectId] });
      }, 500);
    };
    const stop = subscribeLive(orgId, projectId, refresh);
    return () => {
      if (timer) clearTimeout(timer);
      stop();
    };
  }, [orgId, projectId, queryClient]);
}
