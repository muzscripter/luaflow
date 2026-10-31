'use client';

import {
  EVENT_CATEGORIES,
  type CreateIngestKeyRequest,
  type CreatedIngestKeyDto,
  type EventCategory,
  type IngestKeyDto,
  type SdkStatusDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, apiUrl } from './api';

/*
 * shipLua SDK setup for one experience: ingest keys and the ingestion status that drives the
 * Integration page. Routes: analytics/sdk/* in docs/analytics/API_ROUTES.md.
 */

export type SdkStage = SdkStatusDto['stage'];
export type Tone = 'ok' | 'warn' | 'danger' | 'idle' | 'accent';

export const sdkKeys = {
  status: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'sdk', 'status'] as const,
};

const sdkBase = (orgId: string, projectId: string) =>
  `/orgs/${orgId}/projects/${projectId}/analytics/sdk`;

/** How often to ask for status: fast while waiting for events, slow once they flow. */
export function statusRefreshMs(stage: SdkStage | undefined): number | false {
  if (stage === 'waiting_for_first_event' || stage === 'receiving_test_events') return 10_000;
  if (stage === 'no_key') return false;
  return 60_000;
}

export function useSdkStatus(orgId: string, projectId: string) {
  return useQuery({
    queryKey: sdkKeys.status(orgId, projectId),
    queryFn: () => apiFetch<SdkStatusDto>(`${sdkBase(orgId, projectId)}/status`),
    refetchInterval: (query) => statusRefreshMs(query.state.data?.stage),
  });
}

export function useSdkKeyMutations(orgId: string, projectId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: sdkKeys.status(orgId, projectId) });
  return {
    createKey: useMutation({
      mutationFn: (body: CreateIngestKeyRequest) =>
        apiFetch<CreatedIngestKeyDto>(`${sdkBase(orgId, projectId)}/keys`, {
          method: 'POST',
          body,
          csrfToken,
        }),
      onSuccess: refresh,
    }),
    revokeKey: useMutation({
      mutationFn: (keyId: string) =>
        apiFetch<IngestKeyDto>(`${sdkBase(orgId, projectId)}/keys/${keyId}`, {
          method: 'DELETE',
          csrfToken,
        }),
      onSuccess: refresh,
    }),
  };
}

/**
 * What each stage means for the studio. Only `receiving_events` is healthy: a key alone, or
 * only test events, never counts as a working integration.
 */
export const SDK_STAGE: Record<
  SdkStage,
  { label: string; tone: Tone; title: string; body: string; waiting?: boolean }
> = {
  no_key: {
    label: 'Not set up',
    tone: 'idle',
    title: 'No ingest key yet',
    body: 'Create an ingest key to connect your game. Nothing is collected until the SDK sends events with it.',
  },
  waiting_for_first_event: {
    label: 'Waiting',
    tone: 'accent',
    title: 'Waiting for first event…',
    body: 'Your key is ready. Play in Studio with a test key or publish with a live key; events show up here within a minute.',
    waiting: true,
  },
  receiving_test_events: {
    label: 'Test events only',
    tone: 'accent',
    title: 'Receiving test events',
    body: 'Studio test events are arriving. Publish with a live key to start collecting real player data.',
    waiting: true,
  },
  receiving_events: {
    label: 'Healthy',
    tone: 'ok',
    title: 'Healthy',
    body: 'Live events are arriving from your game servers.',
  },
  stale: {
    label: 'Action required',
    tone: 'warn',
    title: 'Action required',
    body: 'No live events have arrived recently. Check that the latest version of your game is published with the SDK and a live key.',
  },
};

export const isHealthy = (stage: SdkStage) => stage === 'receiving_events';

export const CATEGORY_LABEL: Record<EventCategory, string> = {
  session_start: 'Session start',
  session_end: 'Session end',
  design: 'Design',
  progression: 'Progression',
  resource: 'Resource',
  purchase: 'Purchase',
  error: 'Error',
  performance: 'Performance',
  funnel: 'Funnel',
  exposure: 'Experiment exposure',
};

/** Every category, tracked or not, so a gap is visible instead of missing from the list. */
export function categoryRows(status: Pick<SdkStatusDto, 'categories'>) {
  return EVENT_CATEGORIES.map((category) => {
    const row = status.categories.find((c) => c.category === category);
    const count = row?.count ?? 0;
    return {
      category,
      label: CATEGORY_LABEL[category],
      count,
      lastAt: row?.lastAt ?? null,
      tracking: count > 0,
    };
  });
}

export const activeKeys = (keys: readonly IngestKeyDto[]) => keys.filter((k) => !k.revokedAt);

/** True when `version` is older than `latest` (plain x.y.z). */
export function isOutdated(version: string | null, latest: string): boolean {
  if (!version) return false;
  const a = version.split('.').map(Number);
  const b = latest.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

/** Name of the Roblox secret the SDK reads its key from. */
export const SECRET_NAME = 'ShipLuaIngestKey';

/** The host a Roblox secret must allow, the API the SDK talks to. */
export function apiHost(): string {
  const url = apiUrl('');
  try {
    return new URL(
      url,
      typeof window === 'undefined' || window.location.hostname === 'luaflow-web.onrender.com'
        ? 'https://shiplua.com'
        : window.location.origin,
    ).host;
  } catch {
    return 'shiplua.com';
  }
}

export const QUICK_START_LUAU = [
  'local Players = game:GetService("Players")',
  'local ShipLua = require(game.ServerScriptService.ShipLua)',
  '',
  'ShipLua.Init({ Build = "1.0.0" })',
  '',
  'Players.PlayerAdded:Connect(function(player)',
  '\tShipLua:TrackDesign(player, "Tutorial:Complete")',
  'end)',
];
