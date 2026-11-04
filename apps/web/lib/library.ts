'use client';

import type {
  LibraryDto,
  LibraryItemDto,
  MemberPreferencesDto,
  ScheduledAgentsDto,
  SearchResultDto,
  UpdateMemberPreferencesRequest,
} from '@luaflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from './api';

export const libraryKeys = {
  library: (orgId: string) => ['orgs', orgId, 'library'] as const,
  search: (orgId: string, q: string) => ['orgs', orgId, 'search', q] as const,
  scheduled: (orgId: string) => ['orgs', orgId, 'scheduled'] as const,
  preferences: (orgId: string) => ['orgs', orgId, 'me', 'preferences'] as const,
};

/** The member's pinned and recent conversations and experiences in this studio. */
export function useLibrary(orgId: string) {
  return useQuery({
    queryKey: libraryKeys.library(orgId),
    queryFn: () => apiFetch<LibraryDto>(`/orgs/${orgId}/library`),
    refetchInterval: (query) =>
      [...(query.state.data?.pinned ?? []), ...(query.state.data?.recent ?? [])].some(
        (item) => item.answering,
      )
        ? 3000
        : false,
  });
}

/** Pins and unpins experiences and conversations; both refresh the library and the sidebar. */
export function usePinMutation(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id, pinned }: Pick<LibraryItemDto, 'kind' | 'id' | 'pinned'>) =>
      kind === 'experience'
        ? apiFetch<void>(`/orgs/${orgId}/library/experiences/${id}`, {
            method: 'PATCH',
            body: { pinned },
            csrfToken,
          })
        : apiFetch(`/orgs/${orgId}/conversations/${id}`, {
            method: 'PATCH',
            body: { pinned },
            csrfToken,
          }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: libraryKeys.library(orgId) }),
        queryClient.invalidateQueries({ queryKey: ['orgs', orgId, 'conversations'] }),
      ]),
  });
}

/** Records that the member opened an experience, once per page visit. */
export function useRememberExperience(orgId: string, csrfToken: string, projectId: string) {
  const queryClient = useQueryClient();
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (sent.current === projectId) return;
    sent.current = projectId;
    apiFetch<void>(`/orgs/${orgId}/library/experiences/${projectId}/open`, {
      method: 'POST',
      csrfToken,
    }).then(
      () => queryClient.invalidateQueries({ queryKey: libraryKeys.library(orgId) }),
      // Recents are a convenience; a failure here should never disturb the page.
      () => undefined,
    );
  }, [orgId, csrfToken, projectId, queryClient]);
}

/** Value that only changes after the input has been still for `ms`. */
export function useDebounced<T>(value: T, ms = 200): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

export function useStudioSearch(orgId: string, q: string) {
  const query = q.trim();
  return useQuery({
    queryKey: libraryKeys.search(orgId, query),
    queryFn: async () =>
      (
        await apiFetch<{ results: SearchResultDto[] }>(
          `/orgs/${orgId}/search?q=${encodeURIComponent(query)}`,
        )
      ).results,
    enabled: query.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

/** Where a search result opens. */
export function resultPath(result: SearchResultDto): string {
  switch (result.kind) {
    case 'conversation':
      return `/ai?c=${result.id}`;
    case 'experience':
      return `/experiences/${result.id}`;
    case 'task':
      return result.number ? `/tasks?task=${result.number}` : '/tasks';
    case 'release':
      return `/updates/${result.id}`;
    case 'event':
      return `/liveops/${result.id}`;
    case 'agent':
      return '/operations?tab=agents';
    case 'doc':
      return `/library/docs/${result.id}`;
  }
}

export function useScheduled(orgId: string) {
  return useQuery({
    queryKey: libraryKeys.scheduled(orgId),
    queryFn: () => apiFetch<ScheduledAgentsDto>(`/orgs/${orgId}/scheduled`),
    refetchInterval: (query) =>
      query.state.data?.items.some(
        (item) => item.lastRun?.status === 'QUEUED' || item.lastRun?.status === 'RUNNING',
      )
        ? 3000
        : 60_000,
  });
}

/** Pass `null` outside an org layout: nothing is fetched and `data` stays undefined. */
export function usePreferences(orgId: string | null) {
  return useQuery({
    enabled: orgId !== null,
    queryKey: libraryKeys.preferences(orgId ?? ''),
    queryFn: async () =>
      (await apiFetch<{ preferences: MemberPreferencesDto }>(`/orgs/${orgId}/me/preferences`))
        .preferences,
  });
}

export function useUpdatePreferences(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMemberPreferencesRequest) =>
      apiFetch<{ preferences: MemberPreferencesDto }>(`/orgs/${orgId}/me/preferences`, {
        method: 'PATCH',
        body,
        csrfToken,
      }),
    onSuccess: ({ preferences }, body) => {
      queryClient.setQueryData(libraryKeys.preferences(orgId), preferences);
      // The model picker labels the member's default, so it must hear about a change.
      if (body.defaultModel !== undefined) {
        void queryClient.invalidateQueries({ queryKey: ['orgs', orgId, 'ai', 'models'] });
      }
    },
  });
}
