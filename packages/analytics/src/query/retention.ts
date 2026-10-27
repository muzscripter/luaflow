import type { RetentionQuery, RetentionResultDto } from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import {
  cohortValues,
  weightedAverage,
  type LastOffsetRow,
  type OffsetRow,
} from './retention-math.js';
import { robloxAverage } from './roblox-series.js';
import { eventMatchSql, segmentSql } from './sql.js';
import { dayStart } from './time.js';

/**
 * Cohorts by first day (analytics_player_days.cohort_day) and what they did on later days.
 * "Returned" means any activity row for the day, or a matching LIVE event when a return event
 * is chosen. Revenue and playtime are cumulative per cohort member.
 */
export async function computeRetention(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  query: RetentionQuery,
  segment: Prisma.Sql | null,
  today: string,
): Promise<RetentionResultDto> {
  const days = [...new Set(query.days)].sort((a, b) => a - b);
  const maxDay = days.at(-1) ?? 0;
  const notes: string[] = [];
  const useEvent = query.metric === 'retention' && query.returnEvent;
  if (query.returnEvent && query.metric !== 'retention') {
    notes.push(
      'The return event applies to retention only; revenue and playtime use all activity.',
    );
  }

  const scope = Prisma.sql`d.org_id = ${orgId}::uuid AND d.project_id = ${projectId}::uuid
    AND d.cohort_day BETWEEN ${query.from}::date AND ${query.to}::date`;
  const activity = useEvent
    ? Prisma.sql`SELECT DISTINCT e.player_key, (e.occurred_at AT TIME ZONE 'UTC')::date AS day,
          0 AS robux_spent, 0 AS playtime_seconds
        FROM analytics_events e
        WHERE e.org_id = ${orgId}::uuid AND e.project_id = ${projectId}::uuid
          AND e.environment = 'LIVE'::"AnalyticsEnvironment"
          AND e.occurred_at >= ${dayStart(query.from).toISOString()}::timestamptz
          AND e.player_key IS NOT NULL
          AND ${eventMatchSql(useEvent, false)}`
    : Prisma.sql`SELECT d.player_key, d.day, d.robux_spent, d.playtime_seconds
        FROM analytics_player_days d WHERE ${scope}`;
  const ctes = Prisma.sql`WITH cohort AS (
      SELECT d.player_key, d.cohort_day FROM analytics_player_days d
      WHERE ${scope} AND d.day = d.cohort_day ${segmentSql(Prisma.sql`d.player_key`, segment)}
    ), activity AS (${activity})`;

  const sizes = await tx.$queryRaw<{ cohort_day: string; size: number }[]>(Prisma.sql`
    ${ctes}
    SELECT to_char(c.cohort_day, 'YYYY-MM-DD') AS cohort_day, count(*)::int AS size
    FROM cohort c GROUP BY c.cohort_day`);
  const offsets = await tx.$queryRaw<
    { cohort_day: string; offset: number; users: number; robux: number; playtime: number }[]
  >(Prisma.sql`
    ${ctes}
    SELECT to_char(c.cohort_day, 'YYYY-MM-DD') AS cohort_day, (a.day - c.cohort_day)::int AS "offset",
      count(DISTINCT a.player_key)::int AS users,
      coalesce(sum(a.robux_spent), 0)::float8 AS robux,
      coalesce(sum(a.playtime_seconds), 0)::float8 AS playtime
    FROM cohort c JOIN activity a ON a.player_key = c.player_key
      AND a.day >= c.cohort_day AND a.day <= c.cohort_day + ${maxDay}::int
    GROUP BY c.cohort_day, a.day - c.cohort_day`);
  let lastOffsets: LastOffsetRow[] = [];
  if (query.rolling && query.metric === 'retention') {
    const rows = await tx.$queryRaw<{ cohort_day: string; last_offset: number; players: number }[]>(
      Prisma.sql`
        ${ctes}
        SELECT to_char(l.cohort_day, 'YYYY-MM-DD') AS cohort_day, l.last_offset, count(*)::int AS players
        FROM (
          SELECT c.cohort_day, c.player_key, max(a.day - c.cohort_day)::int AS last_offset
          FROM cohort c JOIN activity a ON a.player_key = c.player_key AND a.day >= c.cohort_day
          GROUP BY c.cohort_day, c.player_key
        ) l
        GROUP BY l.cohort_day, l.last_offset`,
    );
    lastOffsets = rows.map((r) => ({
      cohortDay: r.cohort_day,
      lastOffset: r.last_offset,
      players: r.players,
    }));
  }

  const cohorts = cohortValues({
    sizes: new Map(sizes.map((s) => [s.cohort_day, s.size])),
    offsets: offsets.map((r): OffsetRow => ({
      cohortDay: r.cohort_day,
      offset: r.offset,
      users: r.users,
      robux: r.robux,
      playtime: r.playtime,
    })),
    lastOffsets,
    days,
    metric: query.metric,
    rolling: query.rolling,
    today,
  });

  const [d1, d7, d30] = [
    await robloxAverage(tx, orgId, projectId, 'ForwardD1Retention', query.from, query.to),
    await robloxAverage(tx, orgId, projectId, 'ForwardD7Retention', query.from, query.to),
    await robloxAverage(tx, orgId, projectId, 'ForwardD30Retention', query.from, query.to),
  ];
  const hasRoblox = d1.value !== null || d7.value !== null || d30.value !== null;
  const robloxMock = d1.isMock || d7.isMock || d30.isMock;
  if (robloxMock) notes.push('The Roblox comparison comes from the demo connection.');
  if (cohorts.length === 0) notes.push('No players started in this range.');

  return {
    metric: query.metric,
    days,
    cohorts,
    average: weightedAverage(cohorts, days.length),
    roblox: hasRoblox ? { d1: d1.value, d7: d7.value, d30: d30.value } : null,
    meta: { isDemo: robloxMock, notes },
  };
}
