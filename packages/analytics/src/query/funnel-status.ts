import {
  FUNNEL_ACTIVE_THRESHOLD,
  FUNNEL_STATUS_DAYS,
  funnelState,
  type FunnelDefinition,
  type FunnelStatusDto,
} from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import { eventMatchSql, eventScope } from './sql.js';

const DAY_MS = 86_400_000;
/** Saved funnels checked per request; the list page shows at most this many states. */
export const MAX_FUNNEL_STATUSES = 50;

/**
 * Created / receiving / active for one saved funnel, from LIVE events of the last week. Each
 * step's count stops at FUNNEL_ACTIVE_THRESHOLD and the latest event is read newest-first, so
 * the cost per step is bounded by the (project, category, name, time) index, not by traffic.
 */
export async function funnelStatus(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  analysisId: string,
  definition: FunnelDefinition,
  now: Date,
): Promise<FunnelStatusDto> {
  const scope = eventScope(
    orgId,
    projectId,
    'LIVE',
    new Date(now.getTime() - FUNNEL_STATUS_DAYS * DAY_MS),
    now,
  );
  const perStep = definition.steps.map((step, i) => {
    const where = Prisma.sql`${scope} AND ${eventMatchSql(step, false)}`;
    return Prisma.sql`SELECT ${i}::int AS step,
      (SELECT count(*) FROM (
        SELECT 1 FROM analytics_events e WHERE ${where} LIMIT ${FUNNEL_ACTIVE_THRESHOLD}::int
      ) hits)::int AS n,
      (SELECT e.occurred_at FROM analytics_events e WHERE ${where}
        ORDER BY e.occurred_at DESC LIMIT 1) AS last`;
  });
  const rows = await tx.$queryRaw<{ step: number; n: number; last: Date | null }[]>(
    Prisma.sql`${Prisma.join(perStep, ' UNION ALL ')}`,
  );
  const stepEvents = definition.steps.map((_, i) => rows.find((r) => r.step === i)?.n ?? 0);
  const last = rows.reduce<Date | null>(
    (latest, r) => (r.last && (!latest || r.last > latest) ? r.last : latest),
    null,
  );
  return {
    analysisId,
    state: funnelState(stepEvents),
    stepEvents,
    lastEventAt: last?.toISOString() ?? null,
  };
}
