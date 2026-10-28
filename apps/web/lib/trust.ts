'use client';

import type {
  AdminKnownIssueDto,
  AdminReportDto,
  AdminReportUpdate,
  AdminTrustOverview,
  AnnouncementDto,
  AnnouncementWrite,
  CreateReportRequest,
  KnownIssueDto,
  KnownIssuesForUserResponse,
  KnownIssueWrite,
  MyReportDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import { isApiError } from './queries';

export * from './trust-labels';

export const trustKeys = {
  all: ['trust'] as const,
  announcements: ['trust', 'announcements'] as const,
  issues: ['trust', 'known-issues'] as const,
  reports: ['trust', 'reports'] as const,
  admin: (view: string) => ['trust', 'admin', view] as const,
};

// ───────────── Signed-in people ─────────────

export function useAnnouncements() {
  return useQuery({
    queryKey: trustKeys.announcements,
    queryFn: async () => (await apiFetch<{ items: AnnouncementDto[] }>('/announcements')).items,
    staleTime: 5 * 60_000,
  });
}

export function useKnownIssues() {
  return useQuery({
    queryKey: trustKeys.issues,
    queryFn: () => apiFetch<KnownIssuesForUserResponse>('/known-issues'),
  });
}

export function useMyReports() {
  return useQuery({
    queryKey: trustKeys.reports,
    queryFn: async () => (await apiFetch<{ items: MyReportDto[] }>('/reports')).items,
  });
}

export function useSendReport(csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateReportRequest) =>
      apiFetch<MyReportDto>('/reports', { method: 'POST', body, csrfToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trustKeys.reports }),
  });
}

export function useSetAffected(csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, affected }: { id: string; affected: boolean }) =>
      apiFetch<KnownIssueDto>(`/known-issues/${id}/affected`, {
        method: 'PUT',
        body: { affected },
        csrfToken,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trustKeys.issues }),
  });
}

// ───────────── The shipLua team ─────────────

/** True for the team, false for everyone else (the API answers 404). */
export function useIsTrustAdmin() {
  return useQuery({
    queryKey: ['trust', 'admin', 'me'],
    queryFn: async () => {
      try {
        await apiFetch<{ admin: true }>('/trust-admin/me');
        return true;
      } catch (error) {
        if (isApiError(error, 404)) return false;
        throw error;
      }
    },
    staleTime: 10 * 60_000,
  });
}

export function useTrustAdmin(view: 'open' | 'closed' | 'all', enabled: boolean) {
  return useQuery({
    queryKey: trustKeys.admin(view),
    queryFn: () => apiFetch<AdminTrustOverview>(`/trust-admin/overview?view=${view}`),
    enabled,
  });
}

export function useTrustAdminMutations(csrfToken: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: trustKeys.all });
  return {
    updateReport: useMutation({
      mutationFn: ({ id, body }: { id: string; body: AdminReportUpdate }) =>
        apiFetch<AdminReportDto>(`/trust-admin/reports/${id}`, {
          method: 'PATCH',
          body,
          csrfToken,
        }),
      onSuccess: refresh,
    }),
    saveIssue: useMutation({
      mutationFn: ({ id, body }: { id: string | null; body: KnownIssueWrite }) =>
        apiFetch<AdminKnownIssueDto>(
          id ? `/trust-admin/known-issues/${id}` : '/trust-admin/known-issues',
          {
            method: id ? 'PATCH' : 'POST',
            body,
            csrfToken,
          },
        ),
      onSuccess: refresh,
    }),
    saveAnnouncement: useMutation({
      mutationFn: ({ id, body }: { id: string | null; body: AnnouncementWrite }) =>
        apiFetch<AnnouncementDto>(
          id ? `/trust-admin/announcements/${id}` : '/trust-admin/announcements',
          { method: id ? 'PATCH' : 'POST', body, csrfToken },
        ),
      onSuccess: refresh,
    }),
    endAnnouncement: useMutation({
      mutationFn: (id: string) =>
        apiFetch<AnnouncementDto>(`/trust-admin/announcements/${id}/end`, {
          method: 'POST',
          csrfToken,
        }),
      onSuccess: refresh,
    }),
  };
}

// ───────────── Banner dismissals (this browser only) ─────────────

const DISMISSED_KEY = 'shiplua:dismissed-announcements';

export function readDismissed(): string[] {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function writeDismissed(ids: string[]): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids.slice(-50)));
  } catch {
    // Private windows and blocked storage: the banner just comes back next visit.
  }
}
