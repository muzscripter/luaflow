import type { FirstMinutesQuery, FirstMinutesResultDto } from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import { firstMinutes, type FirstMinutesEvent } from './first-minutes-math.js';
import { instantRange } from './time.js';

/** New players read at most (lowest pseudonymous ids first), so the query stays fast. */
export const MAX_FIRST_MINUTES_PLAYERS = 5_000;
/** Events read per player in their first 10 minutes. */
const MAX_EVENTS_PER_PLAYER = 40;

/**
 * New players' first 10 minutes from LIVE SDK events: who joined in the range, what they did in
 * the 10 minutes after their first event, and the most common path with where players stopped.
 */
export async function computeFirstMinutes(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  query: FirstMinutesQuery,
): Promise<FirstMinutesResultDto> {
  const { start, end } = instantRange(query.from, query.to);
  const [{ total } = { total: 0 }] = await tx.$queryRaw<{ total: number }[]>(Prisma.sql`
    SELECT count(*)::int AS total FROM analytics_players p
    WHERE p.org_id = ${orgId}::uuid AND p.project_id = ${projectId}::uuid
      AND p.first_seen_at >= ${start.toISOString()}::timestamptz
      AND p.first_seen_at < ${end.toISOString()}::timestamptz`);
  const players = Math.min(total, MAX_FIRST_MINUTES_PLAYERS);
  const events = await tx.$queryRaw<
    { player_key: string; category: string; name: string }[]
  >(Prisma.sql`
    WITH newbies AS (
      SELECT p.player_key, p.first_seen_at FROM analytics_players p
      WHERE p.org_id = ${orgId}::uuid AND p.project_id = ${projectId}::uuid
        AND p.first_seen_at >= ${start.toISOString()}::timestamptz
        AND p.first_seen_at < ${end.toISOString()}::timestamptz
      ORDER BY p.player_key
      LIMIT ${MAX_FIRST_MINUTES_PLAYERS}
    ), anchored AS (
      -- Each new player's 10 minutes start at their first LIVE event, not at the rollup time.
      SELECT nb.player_key, min(e.occurred_at) AS first_at
      FROM newbies nb
      JOIN analytics_events e ON e.player_key = nb.player_key
      WHERE e.org_id = ${orgId}::uuid AND e.project_id = ${projectId}::uuid
        AND e.environment = 'LIVE'::"AnalyticsEnvironment"
        AND e.occurred_at >= nb.first_seen_at - interval '1 minute'
      GROUP BY nb.player_key
    ), early AS (
      SELECT e.player_key, e.category, e.name, e.occurred_at,
        row_number() OVER (PARTITION BY e.player_key ORDER BY e.occurred_at, e.id) AS n
      FROM analytics_events e
      JOIN anchored a ON a.player_key = e.player_key
      WHERE e.org_id = ${orgId}::uuid AND e.project_id = ${projectId}::uuid
        AND e.environment = 'LIVE'::"AnalyticsEnvironment"
        AND e.occurred_at >= a.first_at
        AND e.occurred_at < a.first_at + interval '10 minutes'
    )
    SELECT player_key, category, name FROM early
    WHERE n <= ${MAX_EVENTS_PER_PLAYER}
    ORDER BY player_key, occurred_at`);
  const rows: FirstMinutesEvent[] = events.map((e) => ({
    playerKey: e.player_key,
    category: e.category,
    name: e.name,
  }));
  return {
    players,
    sampled: total > MAX_FIRST_MINUTES_PLAYERS,
    ...firstMinutes(rows, players),
  };
}
