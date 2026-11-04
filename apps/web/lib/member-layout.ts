'use client';

import type { HomePinDto, MemberLayoutDto, UpdateMemberLayoutRequest } from '@luaflow/contracts';
import { HOME_PIN_LIMIT } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

/*
 * One member's own layout in a studio, kept on the server so it follows them between devices:
 * Home pins, familiarity with Roblox analytics, density and the range game pages open on.
 */

const layoutKey = (orgId: string) => ['orgs', orgId, 'me', 'layout'] as const;

export function useMemberLayout(orgId: string) {
  return useQuery({
    queryKey: layoutKey(orgId),
    queryFn: async () =>
      (await apiFetch<{ layout: MemberLayoutDto }>(`/orgs/${orgId}/me/layout`)).layout,
    staleTime: 60_000,
  });
}

export function useUpdateLayout(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateMemberLayoutRequest) =>
      (
        await apiFetch<{ layout: MemberLayoutDto }>(`/orgs/${orgId}/me/layout`, {
          method: 'PATCH',
          body,
          csrfToken,
        })
      ).layout,
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: layoutKey(orgId) });
      const before = queryClient.getQueryData<MemberLayoutDto>(layoutKey(orgId));
      if (before) {
        queryClient.setQueryData<MemberLayoutDto>(layoutKey(orgId), {
          ...before,
          ...(body.homePins ? { homePins: body.homePins } : {}),
          ...(body.familiarity !== undefined
            ? { familiarity: body.familiarity, familiarityAsked: true }
            : {}),
          ...(body.density ? { density: body.density } : {}),
          ...(body.range !== undefined ? { range: body.range } : {}),
        });
      }
      return { before };
    },
    onError: (_error, _body, context) => {
      if (context?.before) queryClient.setQueryData(layoutKey(orgId), context.before);
    },
    onSuccess: (layout) => queryClient.setQueryData(layoutKey(orgId), layout),
  });
}

export const samePin = (a: HomePinDto, b: HomePinDto) =>
  a.kind === 'metric'
    ? b.kind === 'metric' && a.projectId === b.projectId && a.metric === b.metric
    : b.kind === 'agent' && a.agentId === b.agentId;

/** The pin list with `pin` added or removed; new pins go first, capped at the limit. */
export function togglePin(pins: HomePinDto[], pin: HomePinDto): HomePinDto[] {
  return pins.some((p) => samePin(p, pin))
    ? pins.filter((p) => !samePin(p, pin))
    : [pin, ...pins].slice(0, HOME_PIN_LIMIT);
}
