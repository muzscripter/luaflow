'use client';

import type { InboxMarkRequest, WhatsNewResponse } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export const whatsNewKey = ['whats-new'] as const;

/** Release notes for the signed-in person. Unread here is not the inbox badge. */
export function useWhatsNew() {
  return useQuery({
    queryKey: whatsNewKey,
    queryFn: () => apiFetch<WhatsNewResponse>('/inbox/whats-new'),
    staleTime: 60_000,
  });
}

export function useWhatsNewRead(csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: InboxMarkRequest) =>
      apiFetch<void>('/inbox/mark', { method: 'POST', body, csrfToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: whatsNewKey }),
  });
}
