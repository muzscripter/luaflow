import {
  SEGMENT_SIZE_TTL_MS,
  SegmentDefinitionSchema,
  type SegmentSizeDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type Prisma, type TransactionClient } from '@luaflow/db';
import { countSegment } from './segment-sql.js';

/**
 * Cached member counts for saved segments. The rule:
 * - a count is reused for SEGMENT_SIZE_TTL_MS (players keep playing, so it drifts slowly);
 * - editing the definition clears it (SegmentsService.update);
 * - a count is only stored if the segment was not edited while it ran (updatedAt guard), and
 *   storing it does not move updatedAt, so "Updated" still means a person changed it.
 * The worker sweep recounts the stalest active segments, so lists rarely count on request.
 */

type SegmentRow = Prisma.SegmentGetPayload<object>;

export function isFresh(row: Pick<SegmentRow, 'lastSize' | 'lastEstimatedAt'>, now: Date) {
  return (
    row.lastSize !== null &&
    row.lastEstimatedAt !== null &&
    now.getTime() - row.lastEstimatedAt.getTime() < SEGMENT_SIZE_TTL_MS
  );
}

export function cachedSize(row: SegmentRow): SegmentSizeDto | null {
  if (row.lastSize === null || row.lastEstimatedAt === null) return null;
  const active = row.lastActivePlayers ?? 0;
  return {
    size: row.lastSize,
    activePlayers: active,
    share: active > 0 && row.lastActiveMatching !== null ? row.lastActiveMatching / active : null,
    estimatedAt: row.lastEstimatedAt.toISOString(),
    cached: true,
  };
}

/** Counts the segment now and stores the count unless the segment changed meanwhile. */
export async function recountSegment(
  tx: TransactionClient,
  row: SegmentRow,
  now: Date,
): Promise<SegmentSizeDto> {
  const definition = SegmentDefinitionSchema.parse(row.definition);
  const counts = await countSegment(tx, definition, {
    orgId: row.orgId,
    projectId: row.projectId,
    now,
  });
  await tx.segment.updateMany({
    where: { orgId: row.orgId, id: row.id, updatedAt: row.updatedAt },
    data: {
      lastSize: counts.size,
      lastActiveMatching: counts.activeMatching,
      lastActivePlayers: counts.activePlayers,
      lastEstimatedAt: now,
      updatedAt: row.updatedAt,
    },
  });
  return {
    size: counts.size,
    activePlayers: counts.activePlayers,
    share: counts.activePlayers > 0 ? counts.activeMatching / counts.activePlayers : null,
    estimatedAt: now.toISOString(),
    cached: false,
  };
}

/**
 * Recounts up to `limit` of one studio's active segments whose count is missing or older than
 * the TTL, stalest first. Each count runs in its own short transaction; a failed one (for
 * example a statement timeout on a huge game) is skipped and retried next sweep.
 */
export async function refreshStaleSegmentSizes(
  db: DatabaseClient,
  orgId: string,
  now: Date,
  limit = 10,
): Promise<number> {
  const staleBefore = new Date(now.getTime() - SEGMENT_SIZE_TTL_MS);
  const due = await withTenant(db, orgId, (tx) =>
    tx.segment.findMany({
      where: {
        orgId,
        status: 'ACTIVE',
        OR: [{ lastEstimatedAt: null }, { lastEstimatedAt: { lt: staleBefore } }],
      },
      orderBy: { lastEstimatedAt: { sort: 'asc', nulls: 'first' } },
      take: limit,
    }),
  );
  let counted = 0;
  for (const row of due) {
    try {
      await withTenant(db, orgId, (tx) => recountSegment(tx, row, now));
      counted += 1;
    } catch {
      // Left stale; the next sweep tries again.
    }
  }
  return counted;
}
