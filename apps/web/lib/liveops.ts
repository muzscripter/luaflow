'use client';

import type {
  CreateLiveOpsEventRequest,
  LiveOpsEventDetailDto,
  LiveOpsEventDto,
  LiveOpsPhaseDto,
  UpdateLiveOpsEventRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import { workKeys } from './work';

/** Under the work keys, so task changes also refresh event readiness. */
export const eventKeys = {
  list: (orgId: string) => ['orgs', orgId, 'work', 'events'] as const,
  one: (orgId: string, id: string) => ['orgs', orgId, 'work', 'event', id] as const,
};

export const PHASE_LABEL: Record<LiveOpsPhaseDto, string> = {
  upcoming: 'Upcoming',
  live: 'Live now',
  ended: 'Ended, needs a review',
  completed: 'Completed',
  canceled: 'Canceled',
};

export const REMINDER_LABEL: Record<number, string> = {
  60: '1 hour before',
  1440: '1 day before',
  4320: '3 days before',
};

export function useEvents(orgId: string) {
  return useQuery({
    queryKey: eventKeys.list(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: LiveOpsEventDto[] }>(`/orgs/${orgId}/liveops/events`)).items,
  });
}

export function useEvent(orgId: string, eventId: string) {
  return useQuery({
    queryKey: eventKeys.one(orgId, eventId),
    queryFn: async () =>
      (await apiFetch<{ event: LiveOpsEventDetailDto }>(`/orgs/${orgId}/liveops/events/${eventId}`))
        .event,
  });
}

export function useEventMutations(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: workKeys.all(orgId) });
  const create = useMutation({
    mutationFn: (body: CreateLiveOpsEventRequest) =>
      apiFetch<{ event: LiveOpsEventDetailDto }>(`/orgs/${orgId}/liveops/events`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateLiveOpsEventRequest }) =>
      apiFetch<{ event: LiveOpsEventDetailDto }>(`/orgs/${orgId}/liveops/events/${id}`, {
        method: 'PATCH',
        body,
        csrfToken,
      }),
    onSuccess: refresh,
  });
  const shift = useMutation({
    mutationFn: ({ id, days }: { id: string; days: number }) =>
      apiFetch<{ event: LiveOpsEventDetailDto }>(`/orgs/${orgId}/liveops/events/${id}/shift`, {
        method: 'POST',
        body: { days },
        csrfToken,
      }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/orgs/${orgId}/liveops/events/${id}`, { method: 'DELETE', csrfToken }),
    onSuccess: refresh,
  });
  return { create, update, shift, remove };
}

const dateTime = new Intl.DateTimeFormat('en', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const timeOnly = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' });

/** "Fri, Oct 30, 6:00 PM to Sun, Nov 1, 9:00 PM", in the member's own timezone. */
export function eventWindow(event: { startsAt: string; endsAt: string }): string {
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const sameDay = start.toDateString() === end.toDateString();
  return `${dateTime.format(start)} to ${sameDay ? timeOnly.format(end) : dateTime.format(end)}`;
}

/** "starts in 3 days", "live, ends in 5 hours", "ended 2 days ago". */
export function eventWhen(event: LiveOpsEventDto, now = Date.now()): string {
  const span = (ms: number) => {
    const hours = Math.round(Math.abs(ms) / 3_600_000);
    if (hours < 1) return 'under an hour';
    if (hours < 48) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    const days = Math.round(hours / 24);
    return `${days} days`;
  };
  const start = Date.parse(event.startsAt);
  const end = Date.parse(event.endsAt);
  if (event.phase === 'canceled') return 'Canceled';
  if (event.phase === 'completed') return 'Completed';
  if (now < start) return `Starts in ${span(start - now)}`;
  if (now < end) return `Live, ends in ${span(end - now)}`;
  return `Ended ${span(now - end)} ago`;
}

/** A datetime-local value in the member's timezone, and back to an ISO instant. */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
