'use client';

import type {
  AdReadinessDto,
  AnalyticsAccessRowDto,
  AnalyticsWebhookDto,
  CampaignPlanDto,
  InsightFeedbackRequest,
  InsightMetricDto,
  InsightSignalDto,
  InsightsOverviewDto,
  ReleaseImpactDto,
  SaveCampaignPlanRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export const insightKeys = {
  all: (orgId: string) => ['orgs', orgId, 'insights'] as const,
  overview: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'insights', 'overview', projectId] as const,
  signals: (orgId: string) => ['orgs', orgId, 'insights', 'signals'] as const,
  impact: (orgId: string, releaseId: string) =>
    ['orgs', orgId, 'insights', 'impact', releaseId] as const,
  ads: (orgId: string, projectId: string) => ['orgs', orgId, 'insights', 'ads', projectId] as const,
  plans: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'insights', 'plans', projectId] as const,
  webhook: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'insights', 'webhook', projectId] as const,
};

export function useInsights(orgId: string, projectId: string | undefined) {
  return useQuery({
    queryKey: insightKeys.overview(orgId, projectId ?? ''),
    queryFn: () => apiFetch<InsightsOverviewDto>(`/orgs/${orgId}/insights?projectId=${projectId}`),
    enabled: Boolean(projectId),
    // While Roblox is being read, look again shortly.
    refetchInterval: (query) => (query.state.data?.refreshing ? 3000 : false),
  });
}

export function useRefreshInsights(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (projectId: string) =>
      apiFetch<InsightsOverviewDto>(`/orgs/${orgId}/insights/refresh`, {
        method: 'POST',
        body: { projectId },
        csrfToken,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(insightKeys.overview(orgId, data.project.id), data);
      void queryClient.invalidateQueries({ queryKey: insightKeys.all(orgId) });
    },
  });
}

export function useAnalyticsAccess(orgId: string, enabled = true) {
  return useQuery({
    queryKey: [...insightKeys.all(orgId), 'access'] as const,
    queryFn: async () =>
      (await apiFetch<{ items: AnalyticsAccessRowDto[] }>(`/orgs/${orgId}/insights/access`)).items,
    enabled,
    // Right after connecting, Roblox access is checked in the background; ask again every few
    // seconds until it has been, so the page turns connected without a refresh. Gives up after
    // about two minutes and Integrations' "Check again" takes over.
    refetchInterval: (query) =>
      query.state.data?.some((row) => row.state === 'not_checked') &&
      query.state.dataUpdateCount < 50
        ? 2500
        : false,
  });
}

export function useSignals(orgId: string, enabled = true) {
  return useQuery({
    queryKey: insightKeys.signals(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: InsightSignalDto[] }>(`/orgs/${orgId}/insights/signals`)).items,
    enabled,
  });
}

/** "Was this helpful?" on an insight; the signals list shows the stored answer. */
export function useRateInsight(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: InsightFeedbackRequest) =>
      apiFetch<{ helpful: boolean }>(`/orgs/${orgId}/insights/feedback`, {
        method: 'PUT',
        body,
        csrfToken,
      }),
    onSuccess: ({ helpful }, body) =>
      queryClient.setQueryData<InsightSignalDto[]>(insightKeys.signals(orgId), (items) =>
        items?.map((s) => (s.id === body.insightId ? { ...s, helpful } : s)),
      ),
  });
}

export function useReleaseImpact(orgId: string, releaseId: string, enabled = true) {
  return useQuery({
    queryKey: insightKeys.impact(orgId, releaseId),
    queryFn: () => apiFetch<ReleaseImpactDto>(`/orgs/${orgId}/releases/${releaseId}/impact`),
    enabled,
  });
}

export function useAdReadiness(orgId: string, projectId: string) {
  return useQuery({
    queryKey: insightKeys.ads(orgId, projectId),
    queryFn: () =>
      apiFetch<AdReadinessDto>(`/orgs/${orgId}/insights/ad-readiness?projectId=${projectId}`),
  });
}

export function useCampaignPlans(orgId: string, projectId: string) {
  return useQuery({
    queryKey: insightKeys.plans(orgId, projectId),
    queryFn: async () =>
      (
        await apiFetch<{ items: CampaignPlanDto[] }>(
          `/orgs/${orgId}/campaign-plans?projectId=${projectId}`,
        )
      ).items,
  });
}

export function useCampaignPlanMutations(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: insightKeys.plans(orgId, projectId) });
  return {
    save: useMutation({
      mutationFn: ({ id, body }: { id?: string; body: SaveCampaignPlanRequest }) =>
        apiFetch<{ plan: CampaignPlanDto }>(
          id ? `/orgs/${orgId}/campaign-plans/${id}` : `/orgs/${orgId}/campaign-plans`,
          { method: id ? 'PATCH' : 'POST', body, csrfToken },
        ),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        apiFetch<void>(`/orgs/${orgId}/campaign-plans/${id}`, { method: 'DELETE', csrfToken }),
      onSuccess: refresh,
    }),
  };
}

export function useAnalyticsWebhook(orgId: string, projectId: string) {
  return useQuery({
    queryKey: insightKeys.webhook(orgId, projectId),
    queryFn: async () =>
      (
        await apiFetch<{ webhook: AnalyticsWebhookDto | null }>(
          `/orgs/${orgId}/projects/${projectId}/analytics-webhook`,
        )
      ).webhook,
  });
}

export function useAnalyticsWebhookMutations(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const key = insightKeys.webhook(orgId, projectId);
  const path = `/orgs/${orgId}/projects/${projectId}/analytics-webhook`;
  return {
    save: useMutation({
      mutationFn: (secret: string) =>
        apiFetch<{ webhook: AnalyticsWebhookDto }>(path, {
          method: 'PUT',
          body: { secret },
          csrfToken,
        }),
      onSuccess: ({ webhook }) => queryClient.setQueryData(key, webhook),
    }),
    remove: useMutation({
      mutationFn: () => apiFetch<void>(path, { method: 'DELETE', csrfToken }),
      onSuccess: () => queryClient.setQueryData(key, null),
    }),
  };
}

// ───────────── Formatting ─────────────

type Unit = InsightMetricDto['unit'];

/** Retention and conversion can arrive as 0.23 or 23; both mean 23%. */
const fraction = (unit: Unit, value: number) =>
  unit === 'share' && value > 1 ? value / 100 : value;

export function formatMetric(unit: Unit, value: number | null): string {
  if (value === null) return 'No data';
  switch (unit) {
    case 'share':
      return `${(fraction(unit, value) * 100).toFixed(1)}%`;
    case 'percent':
      return `${value.toFixed(2)}%`;
    case 'minutes':
      return `${value.toFixed(1)} min`;
    case 'robux':
      return `R$${Math.round(value).toLocaleString('en')}`;
    case 'count':
      return Math.round(value).toLocaleString('en');
  }
}

/** The value to draw: shares as percentages so the axis reads like the label. */
export const chartValue = (unit: Unit, value: number) =>
  unit === 'share' ? fraction(unit, value) * 100 : value;

export function formatChange(change: number | null): string {
  if (change === null) return '';
  const pct = Math.round(change * 100);
  if (pct === 0) return 'about level';
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;
}

/** One plain sentence about the last week, for the top of the page. */
export function weekSentence(metric: InsightMetricDto): string {
  if (metric.recent === null) return `${metric.label}: no data from Roblox yet.`;
  const now = formatMetric(metric.unit, metric.recent);
  if (metric.change === null || metric.prior === null) {
    return `${metric.label} averaged ${now} over the last days Roblox reported.`;
  }
  const was = formatMetric(metric.unit, metric.prior);
  const move =
    metric.trend === 'steady'
      ? 'held about level'
      : metric.change > 0
        ? `rose ${Math.abs(Math.round(metric.change * 100))}%`
        : `fell ${Math.abs(Math.round(metric.change * 100))}%`;
  return `${metric.label} ${move} this week (${now}, from ${was} the week before).`;
}
