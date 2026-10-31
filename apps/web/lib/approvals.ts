'use client';

import type { ApprovalTrailDto, ApprovalsDto } from '@luaflow/contracts';
import { isAction, riskOf, type ActionRisk } from '@luaflow/policy';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';

/** Under the work keys, so accepting or dismissing a draft anywhere refreshes the inbox too. */
export const approvalKeys = {
  list: (orgId: string) => ['orgs', orgId, 'work', 'approvals'] as const,
  trail: (orgId: string, draftId: string) =>
    ['orgs', orgId, 'work', 'approvals', draftId, 'trail'] as const,
};

/** Proposals waiting for a person, and those decided in the last 30 days. */
export function useApprovals(orgId: string, enabled = true) {
  return useQuery({
    queryKey: approvalKeys.list(orgId),
    queryFn: () => apiFetch<ApprovalsDto>(`/orgs/${orgId}/approvals`),
    enabled,
    refetchInterval: 60_000,
  });
}

/** The audit log rows about one proposal. */
export function useApprovalTrail(orgId: string, draftId: string) {
  return useQuery({
    queryKey: approvalKeys.trail(orgId, draftId),
    queryFn: () => apiFetch<ApprovalTrailDto>(`/orgs/${orgId}/approvals/${draftId}/trail`),
  });
}

/** Plain words for what each policy action lets approving do, in the order the server checks. */
const ACTION_WORDS: Partial<Record<string, string>> = {
  'agent.approval.decide.development': 'A person decides',
  'task.write': 'Adds or changes tasks',
  'release.manage': 'Creates an update plan',
  'liveops.manage': 'Creates a LiveOps event',
};

export function requirementWords(requires: string[]): { label: string; risk: ActionRisk }[] {
  return requires.filter(isAction).map((action) => ({
    label: ACTION_WORDS[action] ?? action,
    risk: riskOf(action),
  }));
}
