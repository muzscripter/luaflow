'use client';

import type { PlanSettingsDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

const planSettingsKey = (orgId: string) => ['orgs', orgId, 'plan-settings'] as const;

/** How the AI plans for this member: docs with plans, suggested assignees, "always allow". */
export function usePlanSettings(orgId: string) {
  return useQuery({
    queryKey: planSettingsKey(orgId),
    queryFn: () => apiFetch<PlanSettingsDto>(`/orgs/${orgId}/plan-settings`),
  });
}

export function useSavePlanSettings(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PlanSettingsDto) =>
      apiFetch<PlanSettingsDto>(`/orgs/${orgId}/plan-settings`, {
        method: 'PUT',
        body: input,
        csrfToken,
      }),
    onSuccess: (settings) => queryClient.setQueryData(planSettingsKey(orgId), settings),
  });
}
