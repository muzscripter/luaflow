'use client';

import type { MarketGameDetailDto, MarketList, MarketResponse } from '@luaflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export const marketKeys = {
  all: ['market'] as const,
  list: (list: MarketList, genre: string | null) => ['market', 'list', list, genre] as const,
  game: (universeId: string) => ['market', 'game', universeId] as const,
};

export interface MarketListInfo {
  label: string;
  /** What the list is and how it is ranked, shown above the table. */
  about: string;
  group: 'growth' | 'charts';
}

export const MARKET_LIST_INFO: Record<MarketList, MarketListInfo> = {
  rising: {
    label: 'Top rising',
    group: 'growth',
    about:
      'Average players this week against last week, for games with at least 100 players. Ranked so that a big game doubling beats a tiny one jumping from 2 to 20.',
  },
  'small-rising': {
    label: 'Small but rising',
    group: 'growth',
    about: 'The same weekly growth, for games averaging 25 to 100 players.',
  },
  monthly: {
    label: 'Monthly trend',
    group: 'growth',
    about:
      'Average players over the last 28 days against the 28 before. Slower, but harder to fake with one busy weekend.',
  },
  playing: {
    label: 'Playing now',
    group: 'growth',
    about: 'Players in the game at our last reading, within the past hour.',
  },
  new: {
    label: 'New',
    group: 'growth',
    about:
      'Games made in the last 28 days, by average players. Too new to compare with a previous week.',
  },
  studios: {
    label: 'Top studios',
    group: 'growth',
    about: 'Creators ranked by the total average players across their tracked games.',
  },
  screen: {
    label: 'Worth a look',
    group: 'growth',
    about:
      'Games growing over both the month and the week, with steady players, at least 80% likes and an update in the last 30 days. These are signals to research, not advice: ownership, sale status and revenue are unknown.',
  },
  'chart-trending': {
    label: 'Trending',
    group: 'charts',
    about: "Roblox's own Trending chart, organic places only (sponsored places are left out).",
  },
  'chart-up-and-coming': {
    label: 'Up and coming',
    group: 'charts',
    about: "Roblox's own Up-and-Coming chart, organic places only.",
  },
  'chart-top-earning': {
    label: 'Top earning',
    group: 'charts',
    about:
      "Roblox's own Top Earning chart. Roblox publishes the order, not amounts or how it ranks, so ShipLua shows the rank and never estimates revenue.",
  },
  'chart-top-playing': {
    label: 'Top playing now',
    group: 'charts',
    about: "Roblox's own Top Playing Now chart, ranked by players right now.",
  },
};

export function useMarket(list: MarketList, genre: string | null) {
  return useQuery({
    queryKey: marketKeys.list(list, genre),
    queryFn: () =>
      apiFetch<MarketResponse>(
        `/market?list=${list}${genre ? `&genre=${encodeURIComponent(genre)}` : ''}&limit=100`,
      ),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useMarketGame(universeId: string) {
  return useQuery({
    queryKey: marketKeys.game(universeId),
    queryFn: () => apiFetch<MarketGameDetailDto>(`/market/games/${universeId}`),
    staleTime: 60_000,
  });
}

export function useTrackMarketGame(csrfToken: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (link: string) =>
      apiFetch<{ universeId: string }>('/market/track', {
        method: 'POST',
        body: { link },
        csrfToken,
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: marketKeys.all }),
  });
}

/** "+42%" / "−8%"; null stays a dash. */
export function formatChange(change: number | null): string {
  if (change === null) return '—';
  const pct = Math.round(change * 100);
  return `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%`;
}
