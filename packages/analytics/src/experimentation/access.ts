import type { RequestMeta } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import type { TransactionClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import type { Action, AuthorizationRequest } from '@luaflow/policy';

/** What the services need from OrgsService: every permission decision goes through policy. */
export interface ExperimentationAuthorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

export interface ServiceOptions {
  clock?: () => Date;
}

/** The experience must belong to the caller's studio; otherwise it does not exist for them. */
export async function requireProject(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
): Promise<void> {
  const project = await tx.project.findFirst({
    where: { orgId, id: projectId, deletedAt: null },
    select: { id: true },
  });
  if (!project) throw new AppError('not_found', 'Experience not found.');
}

/** A segment chosen for targeting must be an active segment of the same experience. */
export async function requireUsableSegment(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  segmentId: string,
  path: string,
): Promise<{ id: string; name: string }> {
  const segment = await tx.segment.findFirst({
    where: { orgId, projectId, id: segmentId, status: 'ACTIVE' },
    select: { id: true, name: true },
  });
  if (!segment) {
    throw new AppError('validation_failed', 'Pick an active segment of this experience.', [
      { path, message: 'Unknown or archived segment' },
    ]);
  }
  return segment;
}

/** Display names for user ids (approvers, editors); unknown ids map to nothing. */
export async function userNames(
  tx: TransactionClient,
  ids: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (wanted.length === 0) return new Map();
  const users = await tx.user.findMany({
    where: { id: { in: wanted } },
    select: { id: true, displayName: true },
  });
  return new Map(users.map((u) => [u.id, u.displayName]));
}

export function userActor(ctx: MembershipContext) {
  return { type: 'USER' as const, userId: ctx.membership.userId };
}
