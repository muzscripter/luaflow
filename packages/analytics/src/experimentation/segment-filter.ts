import { AppError } from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import type { AnalyticsSegmentFilter } from '../query/types.js';
import { compileSegment } from './segment-sql.js';
import { parseDefinition } from './segments.service.js';

/** Lets analytics queries filter SDK metrics to the current members of a segment. */
export function segmentQueryFilter(clock: () => Date = () => new Date()): AnalyticsSegmentFilter {
  return {
    async playerKeys(tx: TransactionClient, orgId: string, projectId: string, segmentId: string) {
      const row = await tx.segment.findFirst({
        where: { orgId, projectId, id: segmentId },
        select: { definition: true },
      });
      if (!row) throw new AppError('not_found', 'That segment was not found.');
      const where = compileSegment(parseDefinition(row.definition), {
        orgId,
        projectId,
        now: clock(),
      });
      return Prisma.sql`SELECT p.player_key FROM analytics_players p WHERE ${where}`;
    },
  };
}
