'use client';

import type {
  AuditLogEntry,
  AuditReportDto,
  AssistantRunDto,
  AssistantSettingsDto,
  AuditRunDto,
  AuthResponse,
  CapabilityStatusDto,
  ConnectionDto,
  ConnectionOptionsDto,
  FeedbackItemDto,
  FindingDto,
  GameProfileDto,
  InvitationDto,
  MemberDto,
  OrgWithRole,
  ProjectDto,
  SessionSummary,
  HealthOverviewDto,
  AiReviewOverviewDto,
  GuardianTrendDto,
} from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { ApiError, apiFetch } from './api';
import { hasSessionHint, setSessionHint } from './session-hint';

/** Query keys in one place so mutations can invalidate precisely. */
export const keys = {
  me: ['me'] as const,
  orgs: ['orgs'] as const,
  projects: (orgId: string) => ['orgs', orgId, 'projects'] as const,
  project: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId] as const,
  runs: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'runs'] as const,
  recentRuns: (orgId: string) => ['orgs', orgId, 'runs'] as const,
  guardianTrend: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'guardian-trend'] as const,
  report: (orgId: string, projectId: string, runId: string) =>
    ['orgs', orgId, 'projects', projectId, 'runs', runId] as const,
  aiReview: (orgId: string, projectId: string, runId: string) =>
    ['orgs', orgId, 'projects', projectId, 'runs', runId, 'ai-review'] as const,
  aiReviewUsage: (orgId: string) => ['orgs', orgId, 'ai-review'] as const,
  findings: (orgId: string, projectId: string, status: string) =>
    ['orgs', orgId, 'projects', projectId, 'findings', status] as const,
  members: (orgId: string) => ['orgs', orgId, 'members'] as const,
  invitations: (orgId: string) => ['orgs', orgId, 'invitations'] as const,
  activity: (orgId: string) => ['orgs', orgId, 'activity'] as const,
  sessions: ['sessions'] as const,
  authProviders: ['auth', 'providers'] as const,
  signInMethods: ['auth', 'methods'] as const,
  passkeys: ['auth', 'passkeys'] as const,
  profile: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'profile'] as const,
  feedback: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'feedback'] as const,
  assistantRuns: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'assistant'] as const,
  recentAnswers: (orgId: string) => ['orgs', orgId, 'assistant', 'recent'] as const,
  assistantSettings: (orgId: string) => ['orgs', orgId, 'assistant', 'settings'] as const,
  health: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'health'] as const,
  connections: (orgId: string) => ['orgs', orgId, 'connections'] as const,
  capabilities: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'capabilities'] as const,
};

export const isApiError = (error: unknown, status?: number): error is ApiError =>
  error instanceof ApiError && (status === undefined || error.status === status);

/**
 * The signed-in member, or null. `publicPage` (sign-in, invite and join pages) skips the call when
 * this browser has no sign-in on record, so signed-out visitors don't log a 401; it uses its own
 * cache entry, so the app never sees that guess.
 */
export function useMe({ publicPage = false }: { publicPage?: boolean } = {}) {
  return useQuery({
    queryKey: publicPage ? [...keys.me, 'public'] : keys.me,
    queryFn: async () => {
      if (publicPage && !hasSessionHint()) return null;
      try {
        const auth = await apiFetch<AuthResponse>('/auth/me');
        setSessionHint(true);
        return auth;
      } catch (error) {
        if (isApiError(error, 401)) {
          setSessionHint(false);
          return null;
        }
        throw error;
      }
    },
    // Every page reads these: one shared fetch, kept for a few minutes, not one per component.
    staleTime: 5 * 60_000,
  });
}

export function useOrgs(enabled = true) {
  return useQuery({
    queryKey: keys.orgs,
    queryFn: async () => (await apiFetch<{ items: OrgWithRole[] }>('/orgs')).items,
    enabled,
    staleTime: 5 * 60_000,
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

export function useGuardianTrend(orgId: string, projectId: string | undefined) {
  return useQuery({
    queryKey: keys.guardianTrend(orgId, projectId ?? ''),
    queryFn: () =>
      apiFetch<GuardianTrendDto>(`/orgs/${orgId}/projects/${projectId}/guardian-trend`),
    enabled: Boolean(projectId),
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

export function useGameProfile(orgId: string, projectId: string) {
  return useQuery({
    queryKey: keys.profile(orgId, projectId),
    queryFn: async () =>
      (await apiFetch<{ profile: GameProfileDto }>(`/orgs/${orgId}/projects/${projectId}/profile`))
        .profile,
  });
}

export function useFeedback(orgId: string, projectId: string) {
  return useQuery({
    queryKey: keys.feedback(orgId, projectId),
    queryFn: () =>
      apiFetch<{ items: FeedbackItemDto[]; total: number }>(
        `/orgs/${orgId}/projects/${projectId}/feedback`,
      ),
  });
}

const pending = (runs: AssistantRunDto[] | undefined) =>
  runs?.some((run) => run.status === 'QUEUED' || run.status === 'RUNNING') ?? false;

/** Polls while an answer is being written, then stops. */
export function useAssistantRuns(orgId: string, projectId: string) {
  return useQuery({
    queryKey: keys.assistantRuns(orgId, projectId),
    queryFn: async () =>
      (
        await apiFetch<{ items: AssistantRunDto[] }>(
          `/orgs/${orgId}/projects/${projectId}/assistant/runs`,
        )
      ).items,
    refetchInterval: (query) => (pending(query.state.data) ? 2500 : false),
  });
}

export function useRecentAnswers(orgId: string) {
  return useQuery({
    queryKey: keys.recentAnswers(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: AssistantRunDto[] }>(`/orgs/${orgId}/assistant/runs`)).items,
  });
}

export function useAssistantSettings(orgId: string) {
  return useQuery({
    queryKey: keys.assistantSettings(orgId),
    queryFn: async () =>
      (await apiFetch<{ settings: AssistantSettingsDto }>(`/orgs/${orgId}/assistant/settings`))
        .settings,
  });
}

export function useHealth(orgId: string, projectId: string) {
  return useQuery({
    queryKey: keys.health(orgId, projectId),
    queryFn: () => apiFetch<HealthOverviewDto>(`/orgs/${orgId}/projects/${projectId}/health`),
    refetchInterval: (query) => {
      const status = query.state.data?.report?.status;
      return status === 'QUEUED' || status === 'RUNNING' ? 2500 : false;
    },
  });
}

export function useAiReview(orgId: string, projectId: string, runId: string) {
  return useQuery({
    queryKey: keys.aiReview(orgId, projectId, runId),
    queryFn: () =>
      apiFetch<AiReviewOverviewDto>(
        `/orgs/${orgId}/projects/${projectId}/audit-runs/${runId}/ai-review`,
      ),
    refetchInterval: (query) => {
      const status = query.state.data?.review?.status;
      return status === 'QUEUED' || status === 'RUNNING' ? 3000 : false;
    },
  });
}

export function useAiReviewUsage(orgId: string, enabled = true) {
  return useQuery({
    queryKey: keys.aiReviewUsage(orgId),
    queryFn: () =>
      apiFetch<{
        available: boolean;
        used: number;
        limit: number;
        freeAudit: { remaining: number; granted: number };
      }>(`/orgs/${orgId}/ai-review`),
    enabled,
  });
}
