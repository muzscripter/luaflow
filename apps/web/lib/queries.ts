'use client';

import type {
  AuditLogEntry,
  AuditReportDto,
  AuditRunDto,
  AuthResponse,
  CapabilityStatusDto,
  ConnectionDto,
  ConnectionOptionsDto,
  FindingDto,
  InvitationDto,
  MemberDto,
  OrgWithRole,
  ProjectDto,
  SessionSummary,
} from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { ApiError, apiFetch } from './api';

/** Query keys in one place so mutations can invalidate precisely. */
export const keys = {
  me: ['me'] as const,
  orgs: ['orgs'] as const,
  projects: (orgId: string) => ['orgs', orgId, 'projects'] as const,
  project: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId] as const,
  runs: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'runs'] as const,
  recentRuns: (orgId: string) => ['orgs', orgId, 'runs'] as const,
  report: (orgId: string, projectId: string, runId: string) =>
    ['orgs', orgId, 'projects', projectId, 'runs', runId] as const,
  findings: (orgId: string, projectId: string, status: string) =>
    ['orgs', orgId, 'projects', projectId, 'findings', status] as const,
  members: (orgId: string) => ['orgs', orgId, 'members'] as const,
  invitations: (orgId: string) => ['orgs', orgId, 'invitations'] as const,
  activity: (orgId: string) => ['orgs', orgId, 'activity'] as const,
  sessions: ['sessions'] as const,
  connections: (orgId: string) => ['orgs', orgId, 'connections'] as const,
  capabilities: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'capabilities'] as const,
};

export const isApiError = (error: unknown, status?: number): error is ApiError =>
  error instanceof ApiError && (status === undefined || error.status === status);

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return await apiFetch<AuthResponse>('/auth/me');
      } catch (error) {
        if (isApiError(error, 401)) {
          return null;
        }
        throw error;
      }
    },
    staleTime: 60_000,
  });
}

export function useOrgs(enabled = true) {
  return useQuery({
    queryKey: keys.orgs,
    queryFn: async () => (await apiFetch<{ items: OrgWithRole[] }>('/orgs')).items,
    enabled,
  });
}

export function useProjects(orgId: string) {
  return useQuery({
    queryKey: keys.projects(orgId),
    queryFn: async () => (await apiFetch<{ items: ProjectDto[] }>(`/orgs/${orgId}/projects`)).items,
  });
}

export function useProject(orgId: string, projectId: string) {
  return useQuery({
    queryKey: keys.project(orgId, projectId),
    queryFn: async () =>
      (await apiFetch<{ project: ProjectDto }>(`/orgs/${orgId}/projects/${projectId}`)).project,
  });
}

export function useRuns(orgId: string, projectId: string) {
  return useQuery({
    queryKey: keys.runs(orgId, projectId),
    queryFn: async () =>
      (await apiFetch<{ items: AuditRunDto[] }>(`/orgs/${orgId}/projects/${projectId}/audit-runs`))
        .items,
  });
}

export function useRecentRuns(orgId: string) {
  return useQuery({
    queryKey: keys.recentRuns(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: AuditRunDto[] }>(`/orgs/${orgId}/audit-runs`)).items,
  });
}

export function useReport(orgId: string, projectId: string, runId: string | undefined) {
  return useQuery({
    queryKey: keys.report(orgId, projectId, runId ?? ''),
    queryFn: () =>
      apiFetch<AuditReportDto>(`/orgs/${orgId}/projects/${projectId}/audit-runs/${runId}`),
    enabled: Boolean(runId),
    staleTime: Infinity, // a finished report never changes; finding statuses refetch separately
  });
}

export function useFindings(orgId: string, projectId: string, status = 'active') {
  return useQuery({
    queryKey: keys.findings(orgId, projectId, status),
    queryFn: async () =>
      (
        await apiFetch<{ items: FindingDto[] }>(
          `/orgs/${orgId}/projects/${projectId}/findings?status=${status}`,
        )
      ).items,
  });
}

export function useMembers(orgId: string) {
  return useQuery({
    queryKey: keys.members(orgId),
    queryFn: async () => (await apiFetch<{ items: MemberDto[] }>(`/orgs/${orgId}/members`)).items,
  });
}

export function useInvitations(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.invitations(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: InvitationDto[] }>(`/orgs/${orgId}/invitations`)).items,
    enabled,
  });
}

export function useActivity(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.activity(orgId),
    queryFn: () =>
      apiFetch<{ items: AuditLogEntry[]; nextCursor: string | null }>(
        `/orgs/${orgId}/audit-log?limit=100`,
      ),
    enabled,
  });
}

export function useSessions() {
  return useQuery({
    queryKey: keys.sessions,
    queryFn: async () => (await apiFetch<{ items: SessionSummary[] }>('/auth/sessions')).items,
  });
}

export function useConnections(orgId: string, enabled = true) {
  return useQuery({
    queryKey: keys.connections(orgId),
    queryFn: () =>
      apiFetch<{ items: ConnectionDto[]; options: ConnectionOptionsDto }>(
        `/orgs/${orgId}/connections`,
      ),
    enabled,
  });
}

/** Polls while a linked connection has not been checked yet, then stops. */
export function useCapabilities(orgId: string, projectId: string, waiting: boolean) {
  return useQuery({
    queryKey: keys.capabilities(orgId, projectId),
    queryFn: async () =>
      (
        await apiFetch<{ items: CapabilityStatusDto[] }>(
          `/orgs/${orgId}/projects/${projectId}/capabilities`,
        )
      ).items,
    refetchInterval: (query) => (waiting && !query.state.data?.length ? 3000 : false),
  });
}
