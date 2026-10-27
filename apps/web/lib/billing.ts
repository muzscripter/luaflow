'use client';

import type {
  BillingOverviewDto,
  CheckoutRequest,
  LedgerEntryDto,
  MyReferralDto,
  UsageSummaryDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export const billingKeys = {
  all: (orgId: string) => ['orgs', orgId, 'billing'] as const,
  overview: (orgId: string) => ['orgs', orgId, 'billing', 'overview'] as const,
  usage: (orgId: string) => ['orgs', orgId, 'billing', 'usage'] as const,
  ledger: (orgId: string) => ['orgs', orgId, 'billing', 'ledger'] as const,
};

/** `confirming` polls while a returned checkout waits for Stripe's webhook. */
export function useBillingOverview(orgId: string, confirming = false) {
  return useQuery({
    queryKey: billingKeys.overview(orgId),
    queryFn: () => apiFetch<BillingOverviewDto>(`/orgs/${orgId}/billing`),
    refetchInterval: confirming ? 3000 : false,
  });
}

export function useBillingUsage(orgId: string) {
  return useQuery({
    queryKey: billingKeys.usage(orgId),
    queryFn: () => apiFetch<UsageSummaryDto>(`/orgs/${orgId}/billing/usage`),
  });
}

export function useBillingLedger(orgId: string) {
  return useQuery({
    queryKey: billingKeys.ledger(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: LedgerEntryDto[] }>(`/orgs/${orgId}/billing/ledger`)).items,
  });
}

export function useBillingMutations(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: billingKeys.all(orgId) });
  return {
    // Checkout and the portal are Stripe pages; the browser leaves for them.
    checkout: useMutation({
      mutationFn: (body: CheckoutRequest) =>
        apiFetch<{ url: string }>(`/orgs/${orgId}/billing/checkout`, {
          method: 'POST',
          body,
          csrfToken,
        }),
      onSuccess: ({ url }) => window.location.assign(url),
    }),
    portal: useMutation({
      mutationFn: () =>
        apiFetch<{ url: string }>(`/orgs/${orgId}/billing/portal`, { method: 'POST', csrfToken }),
      onSuccess: ({ url }) => window.location.assign(url),
    }),
    spendLimit: useMutation({
      mutationFn: (limit: number | null) =>
        apiFetch<void>(`/orgs/${orgId}/billing/spend-limit`, {
          method: 'PUT',
          body: { limit },
          csrfToken,
        }),
      onSuccess: refresh,
    }),
    redeem: useMutation({
      mutationFn: (code: string) =>
        apiFetch<{ credits: number; expiresAt: string }>(`/orgs/${orgId}/billing/redeem`, {
          method: 'POST',
          body: { code },
          csrfToken,
        }),
      onSuccess: refresh,
    }),
  };
}

const referralKey = ['me', 'referral'] as const;

export function useMyReferral() {
  return useQuery({
    queryKey: referralKey,
    queryFn: () => apiFetch<MyReferralDto>('/auth/referral'),
  });
}

export function useCreateReferral(csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<MyReferralDto>('/auth/referral', { method: 'POST', csrfToken }),
    onSuccess: (data) => queryClient.setQueryData(referralKey, data),
  });
}
