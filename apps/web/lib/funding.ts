'use client';

import type {
  CreateFundingBudgetRequest,
  CreateFundingSpendRequest,
  FundingOverviewDto,
  FundingRevenueDto,
  UpdateFundingBudgetRequest,
  UpdateFundingSpendRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export const fundingKeys = {
  overview: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'funding'] as const,
};

export function useFundingOverview(orgId: string, projectId: string, enabled = true) {
  return useQuery({
    queryKey: fundingKeys.overview(orgId, projectId),
    queryFn: () => apiFetch<FundingOverviewDto>(`/orgs/${orgId}/projects/${projectId}/funding`),
    enabled,
  });
}

/** Stored Roblox revenue for the Game Overview; works while Campaigns is turned off. */
export function useProjectRevenue(orgId: string, projectId: string) {
  return useQuery({
    queryKey: ['orgs', orgId, 'projects', projectId, 'revenue'] as const,
    queryFn: async () =>
      (
        await apiFetch<{ revenue: FundingRevenueDto }>(
          `/orgs/${orgId}/projects/${projectId}/revenue`,
        )
      ).revenue,
  });
}

export function useFundingMutations(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const base = `/orgs/${orgId}/projects/${projectId}/funding`;
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: fundingKeys.overview(orgId, projectId) });
  return {
    createBudget: useMutation({
      mutationFn: (body: CreateFundingBudgetRequest) =>
        apiFetch<{ budget: unknown }>(`${base}/budgets`, { method: 'POST', body, csrfToken }),
      onSuccess: refresh,
    }),
    updateBudget: useMutation({
      mutationFn: ({ id, body }: { id: string; body: UpdateFundingBudgetRequest }) =>
        apiFetch<{ budget: unknown }>(`${base}/budgets/${id}`, {
          method: 'PATCH',
          body,
          csrfToken,
        }),
      onSuccess: refresh,
    }),
    removeBudget: useMutation({
      mutationFn: (id: string) =>
        apiFetch<void>(`${base}/budgets/${id}`, { method: 'DELETE', csrfToken }),
      onSuccess: refresh,
    }),
    createSpend: useMutation({
      mutationFn: (body: CreateFundingSpendRequest) =>
        apiFetch<{ entry: unknown }>(`${base}/spend`, { method: 'POST', body, csrfToken }),
      onSuccess: refresh,
    }),
    updateSpend: useMutation({
      mutationFn: ({ id, body }: { id: string; body: UpdateFundingSpendRequest }) =>
        apiFetch<{ entry: unknown }>(`${base}/spend/${id}`, {
          method: 'PATCH',
          body,
          csrfToken,
        }),
      onSuccess: refresh,
    }),
    removeSpend: useMutation({
      mutationFn: (id: string) =>
        apiFetch<void>(`${base}/spend/${id}`, { method: 'DELETE', csrfToken }),
      onSuccess: refresh,
    }),
  };
}
