'use client';

import type {
  ExperimentDto,
  ExperimentMetric,
  ExperimentResultsDto,
  ExperimentStatusDto,
  RemoteConfigDto,
  RemoteConfigVersionDto,
  SaveExperimentRequest,
  SaveRemoteConfigRequest,
  SaveSegmentRequest,
  SegmentDefinition,
  SegmentDto,
  SegmentEstimateDto,
  SegmentSizeDto,
} from '@luaflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { apiFetch } from './api';
import { formatNumber } from './format';

/*
 * Segments, experiments and remote configs for one experience: typed fetchers, react-query hooks
 * and the labels the pages share. Routes are in docs/analytics/API_ROUTES.md (Experimentation).
 */

export const base = (orgId: string, projectId: string) => `/orgs/${orgId}/projects/${projectId}`;

export const expKeys = {
  all: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId, 'exp'] as const,
  segments: (orgId: string, projectId: string) =>
    [...expKeys.all(orgId, projectId), 'segments'] as const,
  segment: (orgId: string, projectId: string, id: string) =>
    [...expKeys.segments(orgId, projectId), id] as const,
  snapshots: (orgId: string, projectId: string, id: string) =>
    [...expKeys.segment(orgId, projectId, id), 'snapshots'] as const,
  estimate: (orgId: string, projectId: string, definition: string) =>
    [...expKeys.all(orgId, projectId), 'estimate', definition] as const,
  experiments: (orgId: string, projectId: string) =>
    [...expKeys.all(orgId, projectId), 'experiments'] as const,
  experimentList: (orgId: string, projectId: string, status: string, q: string) =>
    [...expKeys.experiments(orgId, projectId), 'list', status, q] as const,
  experiment: (orgId: string, projectId: string, id: string) =>
    [...expKeys.experiments(orgId, projectId), id] as const,
  results: (orgId: string, projectId: string, id: string) =>
    [...expKeys.experiment(orgId, projectId, id), 'results'] as const,
  configs: (orgId: string, projectId: string) =>
    [...expKeys.all(orgId, projectId), 'configs'] as const,
  config: (orgId: string, projectId: string, id: string) =>
    [...expKeys.configs(orgId, projectId), id] as const,
  versions: (orgId: string, projectId: string, id: string) =>
    [...expKeys.config(orgId, projectId, id), 'versions'] as const,
};

/**
 * Single-resource routes may answer `{ segment: {...} }` or the object itself; the contracts do
 * not fix the envelope yet, so both are accepted.
 */
export function unwrap<T>(body: unknown, key: string): T {
  if (body && typeof body === 'object' && key in body) {
    return (body as Record<string, unknown>)[key] as T;
  }
  return body as T;
}

const items = <T>(body: unknown): T[] =>
  Array.isArray(body) ? (body as T[]) : (unwrap<T[] | undefined>(body, 'items') ?? []);

// ───────────── Segments ─────────────

/** Snapshot rows are not in the contracts yet; read what is there and show nothing invented. */
export interface SegmentSnapshot {
  id?: string;
  size?: number | null;
  activePlayers?: number | null;
  createdAt?: string;
  takenAt?: string;
}

/** Active segments (pickers); `includeArchived` adds archived ones for the segments list. */
export function useSegments(
  orgId: string,
  projectId: string,
  options: { includeArchived?: boolean } = {},
) {
  const archived = options.includeArchived ? '?archived=true' : '';
  return useQuery({
    queryKey: [...expKeys.segments(orgId, projectId), archived ? 'all' : 'active'],
    queryFn: async () =>
      items<SegmentDto>(await apiFetch(`${base(orgId, projectId)}/segments${archived}`)),
  });
}

/** A saved segment's member count; the server reuses its cached count while it is fresh. */
export function useSegmentSize(orgId: string, projectId: string, id: string | undefined) {
  return useQuery({
    queryKey: [...expKeys.segment(orgId, projectId, id ?? ''), 'size'],
    queryFn: () => apiFetch<SegmentSizeDto>(`${base(orgId, projectId)}/segments/${id}/size`),
    enabled: Boolean(id),
    staleTime: 60_000,
  });
}

/** "Count again": asks the server to recount now instead of reusing its cached count. */
export function useRecountSegmentSize(orgId: string, projectId: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<SegmentSizeDto>(`${base(orgId, projectId)}/segments/${id}/size?refresh=1`),
    onSuccess: (size) =>
      queryClient.setQueryData([...expKeys.segment(orgId, projectId, id), 'size'], size),
  });
}

export function useSegment(orgId: string, projectId: string, id: string | undefined) {
  return useQuery({
    queryKey: expKeys.segment(orgId, projectId, id ?? ''),
    queryFn: async () =>
      unwrap<SegmentDto>(await apiFetch(`${base(orgId, projectId)}/segments/${id}`), 'segment'),
    enabled: Boolean(id),
  });
}

export function useSegmentSnapshots(orgId: string, projectId: string, id: string | undefined) {
  return useQuery({
    queryKey: expKeys.snapshots(orgId, projectId, id ?? ''),
    queryFn: async () =>
      items<SegmentSnapshot>(await apiFetch(`${base(orgId, projectId)}/segments/${id}/snapshots`)),
    enabled: Boolean(id),
  });
}

/** Live size estimate for a definition. Pass null while the definition cannot be saved. */
export function useSegmentEstimate(
  orgId: string,
  projectId: string,
  definition: SegmentDefinition | null,
  csrfToken: string,
) {
  const serialized = definition ? JSON.stringify(definition) : '';
  return useQuery({
    queryKey: expKeys.estimate(orgId, projectId, serialized),
    queryFn: () =>
      apiFetch<SegmentEstimateDto>(`${base(orgId, projectId)}/segments/estimate`, {
        method: 'POST',
        body: { definition },
        csrfToken,
      }),
    enabled: definition !== null,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** "~1,240 players · 12% of active", never more precise than an estimate is. */
export function formatEstimate(
  estimate: Pick<SegmentEstimateDto, 'size' | 'activePlayers' | 'share'>,
) {
  const share =
    estimate.share ?? (estimate.activePlayers > 0 ? estimate.size / estimate.activePlayers : null);
  const players = `~${formatNumber(estimate.size)} ${estimate.size === 1 ? 'player' : 'players'}`;
  if (share === null) return players;
  const percent = share * 100;
  const shown = percent > 0 && percent < 1 ? '<1' : String(Math.round(percent));
  return `${players} · ${shown}% of active`;
}

// ───────────── Experiments ─────────────

export type ExperimentFilter = ExperimentStatusDto | 'ALL';

export function useExperiments(orgId: string, projectId: string, status: ExperimentFilter, q = '') {
  return useQuery({
    queryKey: expKeys.experimentList(orgId, projectId, status, q),
    queryFn: async () => {
      const params = new URLSearchParams({ status });
      if (q.trim()) params.set('q', q.trim());
      return items<ExperimentDto>(
        await apiFetch(`${base(orgId, projectId)}/experiments?${params.toString()}`),
      );
    },
    placeholderData: keepPreviousData,
  });
}

export function useExperiment(orgId: string, projectId: string, id: string | undefined) {
  return useQuery({
    queryKey: expKeys.experiment(orgId, projectId, id ?? ''),
    queryFn: async () =>
      unwrap<ExperimentDto>(
        await apiFetch(`${base(orgId, projectId)}/experiments/${id}`),
        'experiment',
      ),
    enabled: Boolean(id),
  });
}

/** Results refresh every minute while the experiment runs. */
export function useExperimentResults(
  orgId: string,
  projectId: string,
  id: string,
  status: ExperimentStatusDto,
) {
  return useQuery({
    queryKey: expKeys.results(orgId, projectId, id),
    queryFn: () =>
      apiFetch<ExperimentResultsDto>(`${base(orgId, projectId)}/experiments/${id}/results`),
    enabled: status !== 'DRAFT' && status !== 'SCHEDULED',
    refetchInterval: status === 'RUNNING' ? 60_000 : false,
  });
}

// ───────────── Remote configs ─────────────

export function useConfigs(orgId: string, projectId: string) {
  return useQuery({
    queryKey: expKeys.configs(orgId, projectId),
    queryFn: async () =>
      items<RemoteConfigDto>(await apiFetch(`${base(orgId, projectId)}/configs`)),
  });
}

export function useConfig(orgId: string, projectId: string, id: string | undefined) {
  return useQuery({
    queryKey: expKeys.config(orgId, projectId, id ?? ''),
    queryFn: async () =>
      unwrap<RemoteConfigDto>(await apiFetch(`${base(orgId, projectId)}/configs/${id}`), 'config'),
    enabled: Boolean(id),
  });
}

export function useConfigVersions(
  orgId: string,
  projectId: string,
  id: string | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: expKeys.versions(orgId, projectId, id ?? ''),
    queryFn: async () =>
      items<RemoteConfigVersionDto>(
        await apiFetch(`${base(orgId, projectId)}/configs/${id}/versions`),
      ),
    enabled: Boolean(id) && enabled,
  });
}

// ───────────── Mutations ─────────────

export function useExperimentationMutations(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const root = base(orgId, projectId);
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: expKeys.all(orgId, projectId) });
  const send = <T>(path: string, method: string, body?: unknown) =>
    apiFetch<unknown>(`${root}${path}`, { method, body, csrfToken }).then((r) => r as T);

  return {
    saveSegment: useMutation({
      mutationFn: async ({ id, body }: { id?: string; body: SaveSegmentRequest }) =>
        unwrap<SegmentDto>(
          await send(id ? `/segments/${id}` : '/segments', id ? 'PUT' : 'POST', body),
          'segment',
        ),
      onSuccess: invalidate,
    }),
    archiveSegment: useMutation({
      mutationFn: (id: string) => send(`/segments/${id}`, 'DELETE'),
      onSuccess: invalidate,
    }),
    takeSnapshot: useMutation({
      mutationFn: (id: string) => send(`/segments/${id}/snapshots`, 'POST', {}),
      onSuccess: invalidate,
    }),
    saveExperiment: useMutation({
      mutationFn: async ({ id, body }: { id?: string; body: SaveExperimentRequest }) =>
        unwrap<ExperimentDto>(
          await send(id ? `/experiments/${id}` : '/experiments', id ? 'PUT' : 'POST', body),
          'experiment',
        ),
      onSuccess: invalidate,
    }),
    transition: useMutation({
      mutationFn: async ({
        id,
        action,
        note,
      }: {
        id: string;
        action: TransitionAction;
        note?: string;
      }) =>
        unwrap<ExperimentDto>(
          await send(`/experiments/${id}/transition`, 'POST', note ? { action, note } : { action }),
          'experiment',
        ),
      onSuccess: invalidate,
    }),
    acceptProposal: useMutation({
      mutationFn: async (id: string) =>
        unwrap<ExperimentDto>(await send(`/experiments/${id}/accept`, 'POST', {}), 'experiment'),
      onSuccess: invalidate,
    }),
    dismissProposal: useMutation({
      mutationFn: (id: string) => send(`/experiments/${id}/dismiss`, 'POST', {}),
      onSuccess: invalidate,
    }),
    decide: useMutation({
      mutationFn: async ({
        id,
        body,
      }: {
        id: string;
        body: { decision: Decision; variantKey: string | null; note: string | null };
      }) =>
        unwrap<ExperimentDto>(
          await send(`/experiments/${id}/decision`, 'POST', body),
          'experiment',
        ),
      onSuccess: invalidate,
    }),
    saveConfig: useMutation({
      mutationFn: async ({ id, body }: { id?: string; body: SaveRemoteConfigRequest }) =>
        unwrap<RemoteConfigDto>(
          await send(id ? `/configs/${id}` : '/configs', id ? 'PUT' : 'POST', body),
          'config',
        ),
      onSuccess: invalidate,
    }),
    archiveConfig: useMutation({
      mutationFn: (id: string) => send(`/configs/${id}`, 'DELETE'),
      onSuccess: invalidate,
    }),
    rollbackConfig: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        send(`/configs/${id}/rollback`, 'POST', { version }),
      onSuccess: invalidate,
    }),
  };
}

// ───────────── Labels and status ─────────────

export type Tone = 'ok' | 'warn' | 'danger' | 'idle' | 'accent';

export const EXPERIMENT_STATUSES: ExperimentStatusDto[] = [
  'DRAFT',
  'RUNNING',
  'SCHEDULED',
  'COMPLETED',
  'CANCELED',
  'ARCHIVED',
];

export const EXPERIMENT_STATUS: Record<ExperimentStatusDto, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Draft', tone: 'idle' },
  SCHEDULED: { label: 'Scheduled', tone: 'accent' },
  RUNNING: { label: 'Running', tone: 'ok' },
  COMPLETED: { label: 'Completed', tone: 'accent' },
  CANCELED: { label: 'Canceled', tone: 'warn' },
  ARCHIVED: { label: 'Archived', tone: 'idle' },
};

export type TransitionAction = 'schedule' | 'start' | 'stop' | 'cancel' | 'archive';
export type Decision = 'SHIP_VARIANT' | 'KEEP_CONTROL' | 'INCONCLUSIVE';

/** Status changes allowed from each status, in the order the buttons appear. */
export function allowedTransitions(
  experiment: Pick<ExperimentDto, 'status' | 'plannedStartAt'>,
): TransitionAction[] {
  switch (experiment.status) {
    case 'DRAFT':
      return experiment.plannedStartAt ? ['start', 'schedule', 'cancel'] : ['start', 'cancel'];
    case 'SCHEDULED':
      return ['start', 'cancel'];
    case 'RUNNING':
      return ['stop', 'cancel'];
    case 'COMPLETED':
    case 'CANCELED':
      return ['archive'];
    case 'ARCHIVED':
      return [];
  }
}

/** What each status change does to live players, shown before the person confirms. */
export const TRANSITION_COPY: Record<
  TransitionAction,
  { label: string; title: string; body: string; confirm: string; danger?: boolean }
> = {
  schedule: {
    label: 'Schedule',
    title: 'Schedule this experiment?',
    body: 'It starts by itself at the planned start time. From then on, live players in the audience are split between the variants and some of them get a different game than today.',
    confirm: 'Schedule',
  },
  start: {
    label: 'Start',
    title: 'Start this experiment now?',
    body: 'Starting changes what live players get. Players in the audience are enrolled as they join and receive their variant’s value instead of the current one. The experiment can no longer be edited.',
    confirm: 'Start experiment',
  },
  stop: {
    label: 'Stop',
    title: 'Stop this experiment?',
    body: 'No new players are enrolled and everyone goes back to the normal config values. Results are frozen at this point and the experiment is marked completed.',
    confirm: 'Stop experiment',
  },
  cancel: {
    label: 'Cancel',
    title: 'Cancel this experiment?',
    body: 'Players go back to the normal config values and no decision is recorded. Use this when the experiment was set up wrong; to end a finished test, stop it instead.',
    confirm: 'Cancel experiment',
    danger: true,
  },
  archive: {
    label: 'Archive',
    title: 'Archive this experiment?',
    body: 'It moves to the archive and out of the main list. Results stay readable.',
    confirm: 'Archive',
  },
};

export const DECISION_LABEL: Record<Decision, string> = {
  SHIP_VARIANT: 'Ship a variant',
  KEEP_CONTROL: 'Keep the control',
  INCONCLUSIVE: 'Inconclusive',
};

export type Verdict = ExperimentResultsDto['verdict'];

/** Verdict chips. Only `variant_better` and `variant_worse` claim a difference. */
export const VERDICT: Record<Verdict, { label: string; tone: Tone }> = {
  collecting: { label: 'Collecting data', tone: 'idle' },
  not_enough_data: { label: 'Not enough data', tone: 'idle' },
  variant_better: { label: 'Variant better', tone: 'ok' },
  variant_worse: { label: 'Variant worse', tone: 'danger' },
  no_detectable_difference: { label: 'No detectable difference', tone: 'idle' },
  guardrail_harm: { label: 'Guardrail harmed', tone: 'danger' },
  srm_warning: { label: 'Check allocation', tone: 'warn' },
};

export const METRIC: Record<
  ExperimentMetric,
  { label: string; description: string; kind: 'share' | 'count' | 'seconds' | 'robux' }
> = {
  d1_retention: {
    label: 'Day 1 retention',
    description: 'Share of players who come back the day after they were enrolled.',
    kind: 'share',
  },
  d7_retention: {
    label: 'Day 7 retention',
    description: 'Share of players who come back seven days after they were enrolled.',
    kind: 'share',
  },
  sessions_per_user: {
    label: 'Sessions per player',
    description: 'Average number of sessions each enrolled player played.',
    kind: 'count',
  },
  playtime_per_user: {
    label: 'Playtime per player',
    description: 'Average total time each enrolled player spent in the game.',
    kind: 'seconds',
  },
  payer_conversion: {
    label: 'Payer conversion',
    description: 'Share of enrolled players who bought anything.',
    kind: 'share',
  },
  revenue_per_user: {
    label: 'Robux per player',
    description: 'Average Robux spent by each enrolled player, payers or not.',
    kind: 'robux',
  },
  error_rate: {
    label: 'Error rate',
    description: 'Script errors reported per session. Lower is better; a good guardrail.',
    kind: 'count',
  },
};

/** Formats a metric's mean in its own unit. */
export function formatMetric(metric: ExperimentMetric, value: number | null): string {
  if (value === null) return '—';
  switch (METRIC[metric].kind) {
    case 'share':
      return `${(value * 100).toFixed(1)}%`;
    case 'seconds':
      return value >= 3600 ? `${(value / 3600).toFixed(1)} h` : `${(value / 60).toFixed(1)} min`;
    case 'robux':
      return `R$ ${value.toFixed(2)}`;
    default:
      return value.toFixed(2);
  }
}

/** "+4.2%" for a relative lift of 0.042. */
export function formatLift(lift: number | null): string {
  if (lift === null) return '—';
  const percent = lift * 100;
  return `${percent > 0 ? '+' : ''}${percent.toFixed(1)}%`;
}

export const formatPValue = (p: number | null) =>
  p === null ? '—' : p < 0.001 ? '< 0.001' : p.toFixed(3);

/** Share of the needed sample a variant has, for the progress bar; null when not planned. */
export function sampleProgress(users: number, required: number | null): number | null {
  if (!required || required <= 0) return null;
  return Math.min(1, users / required);
}

/** The value, once it has stopped changing for `ms`. */
export function useDebounced<T>(value: T, ms = 600): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
