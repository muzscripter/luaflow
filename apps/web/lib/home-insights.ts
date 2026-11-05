'use client';

import type { HomeInsightCardDto, HomeInsightsDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

/** Home shows this many of the day's cards; the rest are on each game's pages. */
export const SHOWN_CARDS = 5;

export const homeInsightKeys = {
  today: (orgId: string) => ['orgs', orgId, 'home-insights'] as const,
};

/** Today's insight cards, written once a day by the worker from the studio's own data. */
export function useHomeInsights(orgId: string, enabled = true) {
  return useQuery({
    queryKey: homeInsightKeys.today(orgId),
    queryFn: () => apiFetch<HomeInsightsDto>(`/orgs/${orgId}/home-insights`),
    enabled,
    staleTime: 10 * 60_000,
  });
}

/** Only links that stay inside the studio's pages; anything else is not shown. */
export function evidenceHref(card: HomeInsightCardDto, href: (path?: string) => string) {
  return /^\/[a-z0-9/-]+$/i.test(card.evidencePath) ? href(card.evidencePath) : null;
}

function useUpdateCards(orgId: string) {
  const queryClient = useQueryClient();
  return (update: (cards: HomeInsightCardDto[]) => HomeInsightCardDto[]) =>
    queryClient.setQueryData<HomeInsightsDto>(homeInsightKeys.today(orgId), (data) =>
      data ? { ...data, cards: update(data.cards) } : data,
    );
}

export function useRateHomeInsight(orgId: string, csrfToken: string) {
  const update = useUpdateCards(orgId);
  return useMutation({
    mutationFn: ({ id, helpful }: { id: string; helpful: boolean }) =>
      apiFetch<{ helpful: boolean }>(`/orgs/${orgId}/home-insights/${id}/feedback`, {
        method: 'PUT',
        body: { helpful },
        csrfToken,
      }),
    onSuccess: ({ helpful }, { id }) =>
      update((cards) => cards.map((c) => (c.id === id ? { ...c, helpful } : c))),
  });
}

/** Hides a card for the whole studio. */
export function useDismissHomeInsight(orgId: string, csrfToken: string) {
  const update = useUpdateCards(orgId);
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/orgs/${orgId}/home-insights/${id}/dismiss`, {
        method: 'POST',
        body: {},
        csrfToken,
      }),
    onSuccess: (_data, id) => update((cards) => cards.filter((c) => c.id !== id)),
  });
}
