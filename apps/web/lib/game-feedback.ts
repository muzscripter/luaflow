'use client';

import type {
  GameFeedbackItemDto,
  GameFeedbackListDto,
  GameFeedbackStatusDto,
  GameFeedbackThemesDto,
} from '@luaflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export const gameFeedbackKeys = {
  all: (orgId: string, projectId: string) => ['game-feedback', orgId, projectId] as const,
  list: (
    orgId: string,
    projectId: string,
    status: GameFeedbackStatusDto,
    category: string | null,
  ) => ['game-feedback', orgId, projectId, status, category] as const,
};

const base = (orgId: string, projectId: string) =>
  `/orgs/${orgId}/projects/${projectId}/game-feedback`;

export function useGameFeedback(
  orgId: string,
  projectId: string,
  status: GameFeedbackStatusDto,
  category: string | null,
) {
  return useQuery({
    queryKey: gameFeedbackKeys.list(orgId, projectId, status, category),
    queryFn: () =>
      apiFetch<GameFeedbackListDto>(
        `${base(orgId, projectId)}?status=${status}${category ? `&category=${encodeURIComponent(category)}` : ''}`,
      ),
    placeholderData: keepPreviousData,
    // New notes arrive from live servers; a slow poll keeps the inbox current.
    refetchInterval: 60_000,
  });
}

/** Older items for "Show more", fetched by id cursor. */
export function fetchOlderFeedback(
  orgId: string,
  projectId: string,
  status: GameFeedbackStatusDto,
  category: string | null,
  before: string,
) {
  return apiFetch<GameFeedbackListDto>(
    `${base(orgId, projectId)}?status=${status}&before=${before}${category ? `&category=${encodeURIComponent(category)}` : ''}`,
  );
}

/** Repeated words and phrases in the last 30 days of live feedback. */
export function useFeedbackThemes(orgId: string, projectId: string) {
  return useQuery({
    queryKey: [...gameFeedbackKeys.all(orgId, projectId), 'themes'],
    queryFn: () => apiFetch<GameFeedbackThemesDto>(`${base(orgId, projectId)}/themes?days=30`),
    staleTime: 5 * 60_000,
  });
}

export function useSetFeedbackStatus(orgId: string, projectId: string, csrfToken: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: GameFeedbackStatusDto }) =>
      apiFetch<GameFeedbackItemDto>(`${base(orgId, projectId)}/${id}`, {
        method: 'PATCH',
        body: { status },
        csrfToken,
      }),
    onSettled: () => client.invalidateQueries({ queryKey: gameFeedbackKeys.all(orgId, projectId) }),
  });
}

export function useDeleteFeedback(orgId: string, projectId: string, csrfToken: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch(`${base(orgId, projectId)}/${id}`, { method: 'DELETE', csrfToken }),
    onSettled: () => client.invalidateQueries({ queryKey: gameFeedbackKeys.all(orgId, projectId) }),
  });
}

export function useSetFeedbackRetention(orgId: string, projectId: string, csrfToken: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (retentionDays: number) =>
      apiFetch<{ retentionDays: number }>(`${base(orgId, projectId)}/settings`, {
        method: 'PUT',
        body: { retentionDays },
        csrfToken,
      }),
    onSettled: () => client.invalidateQueries({ queryKey: gameFeedbackKeys.all(orgId, projectId) }),
  });
}

export const SUBMIT_FEEDBACK_SNIPPET = `-- Server Script: your feedback form fires this RemoteEvent with the text.
local ShipLua = require(game.ServerScriptService.ShipLua)
local SendFeedback = game.ReplicatedStorage.SendFeedback

SendFeedback.OnServerEvent:Connect(function(player, text, rating)
  local ok, reason = ShipLua:SubmitFeedback(player, text, {
    Category = "Bug",  -- your own label: "Idea", "Shop", "Level 3"
    Rating = rating,   -- optional, 1 to 5
  })
  -- reason is a short message you can show the player when ok is false
end)`;
