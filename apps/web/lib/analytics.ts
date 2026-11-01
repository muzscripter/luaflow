'use client';

import type {
  AnalyticsEnvironmentDto,
  AnalyticsQuery,
  AnomalyDto,
  DashboardDto,
  DistributionQuery,
  DistributionResultDto,
  FunnelQuery,
  FunnelResultDto,
  FunnelStatusDto,
  LiveEventDto,
  LiveEventsQuery,
  MetricDefinitionDto,
  ProductsResultDto,
  QueryResultDto,
  RealtimeDto,
  RetentionQuery,
  RetentionResultDto,
  SaveAnalysisRequest,
  SaveDashboardRequest,
  SavedAnalysisDto,
  SdkStatusDto,
} from '@luaflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export * from './analytics-format';

/*
 * Typed fetchers and react-query hooks for the analytics routes in docs/analytics/API_ROUTES.md.
 * Query routes are POSTs (the body is the query), so they need the CSRF token like any unsafe
 * request; they are still read with useQuery, keyed by the body, so changing a control refetches.
 */

const base = (orgId: string, projectId: string) => `/orgs/${orgId}/projects/${projectId}/analytics`;

/** List routes answer `{ items }`; accept a bare array too while the API is being built. */
async function list<T>(path: string): Promise<T[]> {
  const body = await apiFetch<{ items: T[] } | T[]>(path);
  return Array.isArray(body) ? body : (body.items ?? []);
}

/**
 * Write/get routes wrap the entity (`{ analysis }`, `{ dashboard }`, `{ anomaly }`). Accept a bare
 * object too so older mocks keep working.
 */
async function entity<T>(
  path: string,
  key: 'analysis' | 'dashboard' | 'anomaly',
  init?: Parameters<typeof apiFetch<T>>[1],
): Promise<T> {
  const body = await apiFetch<Record<string, T> | T>(path, init);
  if (body && typeof body === 'object' && key in body) {
    return (body as Record<string, T>)[key] as T;
  }
  return body as T;
}

export const analyticsKeys = {
  all: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'analytics'] as const,
  metrics: (orgId: string, projectId: string) =>
    [...analyticsKeys.all(orgId, projectId), 'metrics'] as const,
  query: (orgId: string, projectId: string, query: unknown) =>
    [...analyticsKeys.all(orgId, projectId), 'query', query] as const,
  realtime: (orgId: string, projectId: string, env: string) =>
    [...analyticsKeys.all(orgId, projectId), 'realtime', env] as const,
  funnel: (orgId: string, projectId: string, query: unknown) =>
    [...analyticsKeys.all(orgId, projectId), 'funnel', query] as const,
  retention: (orgId: string, projectId: string, query: unknown) =>
    [...analyticsKeys.all(orgId, projectId), 'retention', query] as const,
  distribution: (orgId: string, projectId: string, query: unknown) =>
    [...analyticsKeys.all(orgId, projectId), 'distribution', query] as const,
  products: (orgId: string, projectId: string, from: string, to: string) =>
    [...analyticsKeys.all(orgId, projectId), 'products', from, to] as const,
  saved: (orgId: string, projectId: string) =>
    [...analyticsKeys.all(orgId, projectId), 'saved'] as const,
  funnelStatus: (orgId: string, projectId: string) =>
    [...analyticsKeys.all(orgId, projectId), 'funnel-status'] as const,
  dashboards: (orgId: string, projectId: string) =>
    [...analyticsKeys.all(orgId, projectId), 'dashboards'] as const,
  dashboard: (orgId: string, projectId: string, dashboardId: string) =>
    [...analyticsKeys.all(orgId, projectId), 'dashboards', dashboardId] as const,
  anomalies: (orgId: string, projectId: string) =>
    [...analyticsKeys.all(orgId, projectId), 'anomalies'] as const,
  sdkStatus: (orgId: string, projectId: string) =>
    [...analyticsKeys.all(orgId, projectId), 'sdk', 'status'] as const,
  liveEvents: (orgId: string, projectId: string, filters: unknown) =>
    [...analyticsKeys.all(orgId, projectId), 'sdk', 'events', filters] as const,
};

/** The query as sent: defaults filled so equal queries share a cache entry. */
export type AnalyticsQueryInput = Partial<AnalyticsQuery> &
  Pick<AnalyticsQuery, 'metric' | 'from' | 'to'>;

export function normalizeQuery(q: AnalyticsQueryInput): AnalyticsQuery {
  return {
    metric: q.metric,
    ...(q.event ? { event: q.event } : {}),
    from: q.from,
    to: q.to,
    granularity: q.granularity ?? 'day',
    split: q.split ?? 'none',
    splitLimit: q.splitLimit ?? 5,
    filters: q.filters ?? [],
    ...(q.segmentId ? { segmentId: q.segmentId } : {}),
    compare: q.compare ?? 'none',
    environment: q.environment ?? 'LIVE',
  };
}

// ───────────── Fetchers ─────────────

export const fetchers = {
  metrics: (orgId: string, projectId: string) =>
    list<MetricDefinitionDto>(`${base(orgId, projectId)}/metrics`),
  query: (orgId: string, projectId: string, body: AnalyticsQuery, csrfToken: string) =>
    apiFetch<QueryResultDto>(`${base(orgId, projectId)}/query`, {
      method: 'POST',
      body,
      csrfToken,
    }),
  realtime: (orgId: string, projectId: string, environment: AnalyticsEnvironmentDto) =>
    apiFetch<RealtimeDto>(`${base(orgId, projectId)}/realtime?environment=${environment}`),
  funnel: (orgId: string, projectId: string, body: FunnelQuery, csrfToken: string) =>
    apiFetch<FunnelResultDto>(`${base(orgId, projectId)}/funnels/query`, {
      method: 'POST',
      body,
      csrfToken,
    }),
  retention: (orgId: string, projectId: string, body: RetentionQuery, csrfToken: string) =>
    apiFetch<RetentionResultDto>(`${base(orgId, projectId)}/retention`, {
      method: 'POST',
      body,
      csrfToken,
    }),
  distribution: (orgId: string, projectId: string, body: DistributionQuery, csrfToken: string) =>
    apiFetch<DistributionResultDto>(`${base(orgId, projectId)}/distributions`, {
      method: 'POST',
      body,
      csrfToken,
    }),
  products: (orgId: string, projectId: string, from: string, to: string) =>
    apiFetch<ProductsResultDto>(`${base(orgId, projectId)}/products?from=${from}&to=${to}`),
  saved: (orgId: string, projectId: string) =>
    list<SavedAnalysisDto>(`${base(orgId, projectId)}/saved`),
  dashboards: (orgId: string, projectId: string) =>
    list<DashboardDto>(`${base(orgId, projectId)}/dashboards`),
  dashboard: (orgId: string, projectId: string, dashboardId: string) =>
    entity<DashboardDto>(`${base(orgId, projectId)}/dashboards/${dashboardId}`, 'dashboard'),
  anomalies: (orgId: string, projectId: string) =>
    list<AnomalyDto>(`${base(orgId, projectId)}/anomalies`),
  sdkStatus: (orgId: string, projectId: string) =>
    apiFetch<SdkStatusDto>(`${base(orgId, projectId)}/sdk/status`),
  liveEvents: (orgId: string, projectId: string, filters: Partial<LiveEventsQuery>) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '') search.set(key, String(value));
    }
    return list<LiveEventDto>(`${base(orgId, projectId)}/sdk/events?${search.toString()}`);
  },
};

// ───────────── Hooks ─────────────

export function useMetricCatalog(orgId: string, projectId: string) {
  return useQuery({
    queryKey: analyticsKeys.metrics(orgId, projectId),
    queryFn: () => fetchers.metrics(orgId, projectId),
    staleTime: 5 * 60_000,
  });
}

export function useAnalyticsQuery(
  orgId: string,
  projectId: string,
  csrfToken: string,
  input: AnalyticsQueryInput | null,
  options: { refetchInterval?: number } = {},
) {
  const body = input ? normalizeQuery(input) : null;
  return useQuery({
    queryKey: analyticsKeys.query(orgId, projectId, body),
    queryFn: () => fetchers.query(orgId, projectId, body as AnalyticsQuery, csrfToken),
    enabled: body !== null,
    placeholderData: keepPreviousData,
    ...(options.refetchInterval ? { refetchInterval: options.refetchInterval } : {}),
  });
}

/** Last 24 hours, refreshed every 30 seconds while the page is open. */
export function useRealtime(
  orgId: string,
  projectId: string,
  environment: AnalyticsEnvironmentDto,
) {
  return useQuery({
    queryKey: analyticsKeys.realtime(orgId, projectId, environment),
    queryFn: () => fetchers.realtime(orgId, projectId, environment),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
  });
}

export function useFunnel(
  orgId: string,
  projectId: string,
  csrfToken: string,
  query: FunnelQuery | null,
) {
  return useQuery({
    queryKey: analyticsKeys.funnel(orgId, projectId, query),
    queryFn: () => fetchers.funnel(orgId, projectId, query as FunnelQuery, csrfToken),
    enabled: query !== null,
  });
}

export function useRetention(
  orgId: string,
  projectId: string,
  csrfToken: string,
  query: RetentionQuery,
) {
  return useQuery({
    queryKey: analyticsKeys.retention(orgId, projectId, query),
    queryFn: () => fetchers.retention(orgId, projectId, query, csrfToken),
    placeholderData: keepPreviousData,
  });
}

export function useDistribution(
  orgId: string,
  projectId: string,
  csrfToken: string,
  query: DistributionQuery,
) {
  return useQuery({
    queryKey: analyticsKeys.distribution(orgId, projectId, query),
    queryFn: () => fetchers.distribution(orgId, projectId, query, csrfToken),
    placeholderData: keepPreviousData,
  });
}

export function useProducts(orgId: string, projectId: string, from: string, to: string) {
  return useQuery({
    queryKey: analyticsKeys.products(orgId, projectId, from, to),
    queryFn: () => fetchers.products(orgId, projectId, from, to),
    placeholderData: keepPreviousData,
  });
}

export function useSavedAnalyses(orgId: string, projectId: string) {
  return useQuery({
    queryKey: analyticsKeys.saved(orgId, projectId),
    queryFn: () => fetchers.saved(orgId, projectId),
  });
}

/** Created / receiving / active per saved funnel, keyed by analysis id. */
export function useFunnelStatuses(orgId: string, projectId: string) {
  return useQuery({
    queryKey: analyticsKeys.funnelStatus(orgId, projectId),
    queryFn: async () => {
      const body = await apiFetch<{ items: FunnelStatusDto[] }>(
        `${base(orgId, projectId)}/funnels/status`,
      );
      return new Map(body.items.map((item) => [item.analysisId, item]));
    },
    staleTime: 60_000,
  });
}

export function useSaveAnalysis(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaveAnalysisRequest) =>
      entity<SavedAnalysisDto>(`${base(orgId, projectId)}/saved`, 'analysis', {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData<SavedAnalysisDto[]>(
        analyticsKeys.saved(orgId, projectId),
        (current) =>
          current ? [saved, ...current.filter((item) => item.id !== saved.id)] : [saved],
      );
      void queryClient.invalidateQueries({ queryKey: analyticsKeys.saved(orgId, projectId) });
    },
  });
}

/** Saves changes to an existing analysis in place (the "Edit steps" flow). */
export function useUpdateAnalysis(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: SaveAnalysisRequest }) =>
      entity<SavedAnalysisDto>(`${base(orgId, projectId)}/saved/${id}`, 'analysis', {
        method: 'PATCH',
        body,
        csrfToken,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData<SavedAnalysisDto[]>(
        analyticsKeys.saved(orgId, projectId),
        (current) => current?.map((item) => (item.id === saved.id ? saved : item)),
      );
      void queryClient.invalidateQueries({ queryKey: analyticsKeys.saved(orgId, projectId) });
    },
  });
}

export function useDeleteAnalysis(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (analysisId: string) =>
      apiFetch<void>(`${base(orgId, projectId)}/saved/${analysisId}`, {
        method: 'DELETE',
        csrfToken,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: analyticsKeys.saved(orgId, projectId) }),
  });
}

export function useDashboards(orgId: string, projectId: string) {
  return useQuery({
    queryKey: analyticsKeys.dashboards(orgId, projectId),
    queryFn: () => fetchers.dashboards(orgId, projectId),
  });
}

export function useSaveDashboard(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: SaveDashboardRequest }) =>
      entity<DashboardDto>(
        id ? `${base(orgId, projectId)}/dashboards/${id}` : `${base(orgId, projectId)}/dashboards`,
        'dashboard',
        { method: id ? 'PUT' : 'POST', body, csrfToken },
      ),
    onSuccess: (saved) => {
      queryClient.setQueryData<DashboardDto[]>(
        analyticsKeys.dashboards(orgId, projectId),
        (current) =>
          current
            ? current.some((d) => d.id === saved.id)
              ? current.map((d) => (d.id === saved.id ? saved : d))
              : [...current, saved]
            : current,
      );
      void queryClient.invalidateQueries({ queryKey: analyticsKeys.dashboards(orgId, projectId) });
    },
  });
}

export function useDeleteDashboard(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dashboardId: string) =>
      apiFetch<void>(`${base(orgId, projectId)}/dashboards/${dashboardId}`, {
        method: 'DELETE',
        csrfToken,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: analyticsKeys.dashboards(orgId, projectId) }),
  });
}

export function useAnomalies(orgId: string, projectId: string) {
  return useQuery({
    queryKey: analyticsKeys.anomalies(orgId, projectId),
    queryFn: () => fetchers.anomalies(orgId, projectId),
  });
}

export function useUpdateAnomaly(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: AnomalyDto['status'] }) =>
      entity<AnomalyDto>(`${base(orgId, projectId)}/anomalies/${id}`, 'anomaly', {
        method: 'PATCH',
        body: { status },
        csrfToken,
      }),
    onSuccess: (updated) =>
      queryClient.setQueryData<AnomalyDto[]>(analyticsKeys.anomalies(orgId, projectId), (current) =>
        current?.map((a) => (a.id === updated.id ? updated : a)),
      ),
  });
}

export function useSdkStatus(orgId: string, projectId: string) {
  return useQuery({
    queryKey: analyticsKeys.sdkStatus(orgId, projectId),
    queryFn: () => fetchers.sdkStatus(orgId, projectId),
    refetchInterval: 30_000,
  });
}

/** The live debugger: newest events first, polled every 5 seconds unless paused. */
export function useLiveEvents(
  orgId: string,
  projectId: string,
  filters: Partial<LiveEventsQuery>,
  paused: boolean,
) {
  return useQuery({
    queryKey: analyticsKeys.liveEvents(orgId, projectId, filters),
    queryFn: () => fetchers.liveEvents(orgId, projectId, filters),
    refetchInterval: paused ? false : 5_000,
    placeholderData: keepPreviousData,
  });
}
