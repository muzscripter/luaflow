'use client';

import type {
  MarketCardDto,
  MarketTrendInsights,
  MarketCompareResponse,
  MarketDiscoverResponse,
  MarketFacetsDto,
  MarketThemesResponse,
  MarketFinderResponse,
  MarketGameDetailDto,
  MarketIntelDto,
  MarketList,
  MarketMomentum,
  MarketOpportunitiesResponse,
  MarketResponse,
  MarketRobloxSearchResponse,
  MarketSavedIds,
  MarketSavedResponse,
  MarketSection,
  MarketStudioDetailDto,
  MarketStudiosResponse,
  MarketWindow,
} from '@luaflow/contracts';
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
      "Roblox's own Top Earning chart. Roblox publishes the order, not amounts or how it ranks, so shipLua shows the rank and never estimates revenue.",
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

/** A roblox.com game link (any locale) or a bare place id. */
export function isRobloxLink(text: string): boolean {
  const t = text.trim();
  return /roblox\.com\/(?:[a-z]{2}\/)?games\/\d{1,20}/i.test(t) || /^\d{5,20}$/.test(t);
}

/** Roblox's own search, for names Market does not track yet. Off until enabled. */
export function useRobloxSearch(q: string, enabled: boolean) {
  const term = q.trim();
  return useQuery({
    queryKey: ['market', 'roblox-search', term.toLowerCase()],
    queryFn: () =>
      apiFetch<MarketRobloxSearchResponse>(`/market/roblox-search?q=${encodeURIComponent(term)}`),
    enabled: enabled && term.length >= 2,
    staleTime: 10 * 60_000,
    retry: false,
  });
}

/**
 * Tracks any public Roblox game (owned or not): joins the global tracked set, samples public
 * stats immediately on the server, then adds it to this member's Tracked games list.
 */
export function useTrackMarketGame(orgId: string, csrfToken: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (link: string) => {
      const found = await apiFetch<{ universeId: string }>('/market/track', {
        method: 'POST',
        body: { link },
        csrfToken,
      });
      await apiFetch(`/orgs/${orgId}/market/saved`, {
        method: 'POST',
        body: { universeId: found.universeId },
        csrfToken,
      }).catch(() => undefined);
      return found;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: marketKeys.all });
      void client.invalidateQueries({ queryKey: ['market-saved', orgId] });
    },
  });
}

/** "+42%" / "−8%"; null stays a dash. */
export function formatChange(change: number | null): string {
  if (change === null) return '—';
  const pct = Math.round(change * 100);
  return `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%`;
}

// ── Discovery ──

export const discoveryKeys = {
  discover: (window: MarketWindow, genre: string | null) =>
    ['market', 'discover', window, genre] as const,
  finder: (query: string) => ['market', 'finder', query] as const,
  facets: ['market', 'facets'] as const,
  themes: ['market', 'themes'] as const,
  opportunities: (query: string) => ['market', 'opportunities', query] as const,
  intel: (universeId: string) => ['market', 'intel', universeId] as const,
  compare: (ids: string) => ['market', 'compare', ids] as const,
  studios: (query: string) => ['market', 'studios', query] as const,
  studio: (type: string, id: string) => ['market', 'studio', type, id] as const,
  saved: (orgId: string) => ['market-saved', orgId] as const,
  savedIds: (orgId: string) => ['market-saved', orgId, 'ids'] as const,
};

export function useMarketDiscover(window: MarketWindow, genre: string | null) {
  return useQuery({
    queryKey: discoveryKeys.discover(window, genre),
    queryFn: () =>
      apiFetch<MarketDiscoverResponse>(
        `/market/discover?window=${window}${genre ? `&genre=${encodeURIComponent(genre)}` : ''}`,
      ),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** `query` is a URLSearchParams string of finder filters (see MarketFinderQuerySchema). */
export function useMarketFinder(query: string) {
  return useQuery({
    queryKey: discoveryKeys.finder(query),
    queryFn: () => apiFetch<MarketFinderResponse>(`/market/finder?${query}`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useMarketFacets() {
  return useQuery({
    queryKey: discoveryKeys.facets,
    queryFn: () => apiFetch<MarketFacetsDto>('/market/facets'),
    staleTime: 10 * 60_000,
  });
}

export function useMarketThemes() {
  return useQuery({
    queryKey: discoveryKeys.themes,
    queryFn: () => apiFetch<MarketThemesResponse>('/market/themes'),
    staleTime: 10 * 60_000,
  });
}

export function useMarketOpportunities(query: string) {
  return useQuery({
    queryKey: discoveryKeys.opportunities(query),
    queryFn: () => apiFetch<MarketOpportunitiesResponse>(`/market/opportunities?${query}`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useMarketIntel(universeId: string, enabled = true) {
  return useQuery({
    queryKey: discoveryKeys.intel(universeId),
    queryFn: () => apiFetch<MarketIntelDto>(`/market/intel/${universeId}`),
    staleTime: 60_000,
    enabled: enabled && universeId !== '',
  });
}

export function useMarketCompare(ids: readonly string[]) {
  const key = ids.join(',');
  return useQuery({
    queryKey: discoveryKeys.compare(key),
    queryFn: () => apiFetch<MarketCompareResponse>(`/market/compare?ids=${key}`),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useMarketStudios(query: string) {
  return useQuery({
    queryKey: discoveryKeys.studios(query),
    queryFn: () => apiFetch<MarketStudiosResponse>(`/market/studios?${query}`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useMarketStudio(type: string, creatorId: string) {
  return useQuery({
    queryKey: discoveryKeys.studio(type, creatorId),
    queryFn: () => apiFetch<MarketStudioDetailDto>(`/market/studios/${type}/${creatorId}`),
    staleTime: 60_000,
  });
}

// ── Saved games, lists and alerts (per member, per studio) ──

export function useSavedIds(orgId: string) {
  return useQuery({
    queryKey: discoveryKeys.savedIds(orgId),
    queryFn: () => apiFetch<MarketSavedIds>(`/orgs/${orgId}/market/saved-ids`),
    staleTime: 30_000,
  });
}

export function useSavedGames(orgId: string) {
  return useQuery({
    queryKey: discoveryKeys.saved(orgId),
    queryFn: () => apiFetch<MarketSavedResponse>(`/orgs/${orgId}/market/saved`),
    staleTime: 30_000,
  });
}

type WatchAction =
  | { kind: 'save'; universeId: string; listId?: string }
  | { kind: 'unsave'; universeId: string }
  | { kind: 'update'; universeId: string; note?: string | null; alerts?: boolean }
  | { kind: 'create-list'; name: string }
  | { kind: 'rename-list'; listId: string; name: string }
  | { kind: 'delete-list'; listId: string }
  | { kind: 'add-to-list'; listId: string; universeId: string }
  | { kind: 'remove-from-list'; listId: string; universeId: string }
  | { kind: 'read-alerts' };

/** Every saved-games change goes through one mutation that refreshes saved state after. */
export function useMarketWatch(orgId: string, csrfToken: string) {
  const client = useQueryClient();
  const base = `/orgs/${orgId}/market`;
  return useMutation({
    mutationFn: (a: WatchAction): Promise<unknown> => {
      const send = (method: string, path: string, body?: unknown) =>
        apiFetch<unknown>(`${base}${path}`, { method, body, csrfToken });
      switch (a.kind) {
        case 'save':
          return send('POST', '/saved', { universeId: a.universeId, listId: a.listId });
        case 'unsave':
          return send('DELETE', `/saved/${a.universeId}`);
        case 'update':
          return send('PATCH', `/saved/${a.universeId}`, { note: a.note, alerts: a.alerts });
        case 'create-list':
          return send('POST', '/lists', { name: a.name });
        case 'rename-list':
          return send('PATCH', `/lists/${a.listId}`, { name: a.name });
        case 'delete-list':
          return send('DELETE', `/lists/${a.listId}`);
        case 'add-to-list':
          return send('PUT', `/lists/${a.listId}/games/${a.universeId}`);
        case 'remove-from-list':
          return send('DELETE', `/lists/${a.listId}/games/${a.universeId}`);
        case 'read-alerts':
          return send('POST', '/alerts/read');
      }
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['market-saved', orgId] }),
  });
}

export const WINDOW_LABEL: Record<MarketWindow, string> = {
  '24h': '24 hours',
  '7d': '7 days',
  '30d': '30 days',
};

/** The change for a window: 24h, 7d or 30d. */
export function changeFor(g: MarketCardDto, window: MarketWindow): number | null {
  return window === '24h' ? g.change1 : window === '30d' ? g.change30 : g.change7;
}

export const MOMENTUM_LABEL: Record<MarketMomentum, string> = {
  breakout: 'Breakout',
  accelerating: 'Accelerating',
  emerging: 'Emerging',
  declining: 'Losing momentum',
  established: 'Already popular',
  steady: 'Steady',
};

export const SECTION_INFO: Record<
  MarketSection,
  { title: string; summary: string; about: string }
> = {
  'found-early': {
    title: 'Found early',
    summary: 'Small games that took off since our first reading.',
    about:
      'Games our first reading caught under 1,000 players that now average at least three times as many. Every one rests on a stored reading, never a guess.',
  },
  trending: {
    title: 'Trending now',
    summary: 'Games gaining the most players, size-weighted.',
    about: 'Growth over the chosen window, weighted by size so a real crowd counts for more.',
  },
  fastest: {
    title: 'Fastest growing',
    summary: 'Highest growth rate among games with 100+ players.',
    about: 'The biggest growth rate over the window among games with 100+ players.',
  },
  rising: {
    title: 'Rising games',
    summary: 'Emerging and breakout games, best opportunity first.',
    about: 'Emerging, accelerating and breakout games, ranked by opportunity score.',
  },
  recent: {
    title: 'Recently discovered',
    summary: 'Games we started tracking most recently.',
    about:
      'Games shipLua started tracking most recently, from Roblox charts, related games and studios.',
  },
  popular: {
    title: 'Most popular',
    summary: 'Most players right now.',
    about: 'Most players right now.',
  },
  gainers: {
    title: 'Biggest CCU gainers',
    summary: 'Most average players added.',
    about: 'Most average players added over the window.',
  },
  'visit-gainers': {
    title: 'Biggest visit gainers',
    summary: 'Most visits gained.',
    about: 'Most visits gained over the window, from our own cumulative readings.',
  },
  drops: {
    title: 'Biggest drops',
    summary: 'Most average players lost.',
    about: 'Most average players lost over the window.',
  },
  gems: {
    title: 'Hidden gems',
    summary: 'Well-liked games that are still small.',
    about: 'Well-liked games (88%+ of 200+ votes) that are still small: 20 to 2,000 players.',
  },
};

export function useMarketTrendInsights() {
  return useQuery({
    queryKey: ['market', 'trend-insights'],
    queryFn: () => apiFetch<MarketTrendInsights>('/market/trend-insights'),
    staleTime: 60_000,
  });
}
