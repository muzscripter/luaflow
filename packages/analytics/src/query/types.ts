import { AppError } from '@luaflow/contracts';
import type { Prisma, TransactionClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import type { Action } from '@luaflow/policy';

/** The permission check the analytics services need (OrgsService implements it). */
export interface AnalyticsAuthorizer {
  assertAllowed(ctx: MembershipContext, action: Action): Promise<void>;
}

/**
 * Narrows queries to a segment's members. The segments feature provides it; without one,
 * queries that name a segment are refused.
 */
export interface AnalyticsSegmentFilter {
  /**
   * A subquery selecting the `player_key` of every member of the segment in this org and
   * experience, built with Prisma.sql. Throws AppError('not_found') for an unknown segment.
   */
  playerKeys(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    segmentId: string,
  ): Promise<Prisma.Sql>;
}

export const PROJECT_NOT_FOUND = 'That experience was not found.';

/** 404 unless the experience exists in this org (call inside withTenant). */
export async function assertProject(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
): Promise<void> {
  const project = await tx.project.findFirst({
    where: { orgId, id: projectId, deletedAt: null },
    select: { id: true },
  });
  if (!project) throw new AppError('not_found', PROJECT_NOT_FOUND);
}

/** Resolves a segment filter, or refuses when segments are not wired in yet. */
export async function segmentMembers(
  segments: AnalyticsSegmentFilter | null,
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  segmentId: string | undefined,
): Promise<Prisma.Sql | null> {
  if (!segmentId) return null;
  if (!segments) {
    throw new AppError(
      'validation_failed',
      'Segment filters in analytics queries arrive with the segments feature.',
      [{ path: 'segmentId', message: 'segments are not available yet' }],
    );
  }
  return segments.playerKeys(tx, orgId, projectId, segmentId);
}
