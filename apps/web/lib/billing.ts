'use client';

import type {
  BillingOverviewDto,
  BillingCatalogDto,
  CheckoutRequest,
  GiftCheckoutRequest,
  GiftCodeDto,
  LedgerEntryDto,
  MyReferralDto,
  PaymentMethodsDto,
  RedeemResultDto,
  UsageSummaryDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export const billingKeys = {
  all: (orgId: string) => ['orgs', orgId, 'billing'] as const,
  overview: (orgId: string) => ['orgs', orgId, 'billing', 'overview'] as const,
  usage: (orgId: string) => ['orgs', orgId, 'billing', 'usage'] as const,
  ledger: (orgId: string) => ['orgs', orgId, 'billing', 'ledger'] as const,
  cards: (orgId: string) => ['orgs', orgId, 'billing', 'cards'] as const,
  gifts: (orgId: string) => ['orgs', orgId, 'billing', 'gifts'] as const,
};

/** Plan display names; the ids predate them (see packages/billing catalog). */
export const PLAN_NAMES: Record<string, string> = {
  FREE: 'Free',
  CREATOR: 'Pro',
  STUDIO: 'Pro Plus',
  STUDIO_PRO: 'Enterprise',
};

/** Public configured names for admin views that do not load a studio billing overview. */
export function usePlanNames() {
  const catalog = useQuery({
    queryKey: ['billing', 'catalog'],
    queryFn: () => apiFetch<BillingCatalogDto>('/billing/catalog'),
    staleTime: 60_000,
  });
  return {
    ...PLAN_NAMES,
    ...Object.fromEntries((catalog.data?.plans ?? []).map((plan) => [plan.id, plan.name])),
  };
}

/** `confirming` polls while a returned checkout waits for Stripe's webhook. */
export function useBillingOverview(orgId: string, confirming = false) {
  return useQuery({
    queryKey: billingKeys.overview(orgId),
    queryFn: () => apiFetch<BillingOverviewDto>(`/orgs/${orgId}/billing`),
    refetchInterval: confirming ? 3000 : false,
  });
}

/** For the profile card: quiet when the member cannot see billing. */
export function useBillingSummary(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: billingKeys.overview(orgId),
    queryFn: () => apiFetch<BillingOverviewDto>(`/orgs/${orgId}/billing`),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

export function usePaymentMethods(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: billingKeys.cards(orgId),
    queryFn: () => apiFetch<PaymentMethodsDto>(`/orgs/${orgId}/billing/payment-methods`),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useGifts(orgId: string, enabled: boolean, confirming = false) {
  return useQuery({
    queryKey: billingKeys.gifts(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: GiftCodeDto[] }>(`/orgs/${orgId}/billing/gifts`)).items,
    enabled,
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
    giftCheckout: useMutation({
      mutationFn: (body: GiftCheckoutRequest) =>
        apiFetch<{ url: string }>(`/orgs/${orgId}/billing/gifts/checkout`, {
          method: 'POST',
          body,
          csrfToken,
        }),
      onSuccess: ({ url }) => window.location.assign(url),
    }),
    redeem: useMutation({
      mutationFn: (code: string) =>
        apiFetch<RedeemResultDto>(`/orgs/${orgId}/billing/redeem`, {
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
