'use client';

import type { ContributionsDto, StudioMilestonesDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';

export function useContributions(orgId: string, userId: string | undefined) {
  return useQuery({
    queryKey: ['orgs', orgId, 'members', userId, 'contributions'],
    queryFn: () => apiFetch<ContributionsDto>(`/orgs/${orgId}/members/${userId}/contributions`),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });
}

export function useMilestones(orgId: string) {
  return useQuery({
    queryKey: ['orgs', orgId, 'milestones'],
    queryFn: () => apiFetch<StudioMilestonesDto>(`/orgs/${orgId}/milestones`),
    staleTime: 5 * 60_000,
  });
}
