import type { AnalyticsQuery, EventCategory } from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import type { ComponentRow, SeriesKey } from './sdk-math.js';
import {
  dimensionSql,
  eventMatchSql,
  eventScope,
  filtersSql,
  segmentSql,
  type Dimension,
} from './sql.js';
import type { Granularity } from './time.js';

export interface SdkScanInput {
  orgId: string;
  projectId: string;
  environment: 'LIVE' | 'TEST';
  start: Date;
  end: Date;
  granularity: Granularity;
  split: 'none' | Dimension;
  splitLimit: number;
  filters: AnalyticsQuery['filters'];
  /** The event sdk.event_* metrics count; also ranks split values when set. */
  event?: { category: EventCategory; name?: string | undefined } | undefined;
  /** Whether new vs returning users are needed (joins first-seen times). */
  firstSeen: boolean;
  segment: Prisma.Sql | null;
  /** Label of the single series when there is no split. */
  label: string;
}

interface RawRow {
  t: number | null;
  key: string;
  users: number;
  new_users: number;
  returning_users: number;
  events: number;
  sessions: number;
  session_ends: number;
  session_seconds: number;
  revenue: number;
  payers: number;
  errors: number;
  match_count: number;
  match_users: number;
  match_value: number;
}

const OTHER = 'Other';

/**
 * One grouped scan of analytics_events for a range: per bucket and split key, plus a
 * whole-range row per key (GROUPING SETS), so distinct counts and ratios are exact for every
 * series and total. Split values outside the top N (ranked by distinct players, or by matching
 * events for event metrics) are grouped as "Other" in SQL, so "Other" is exact too.
 */
export async function scanEvents(
  tx: TransactionClient,
  input: SdkScanInput,
): Promise<{ rows: ComponentRow[]; keys: SeriesKey[] }> {
  const scope = Prisma.sql`${eventScope(input.orgId, input.projectId, input.environment, input.start, input.end)}
    ${filtersSql(input.filters)}
    ${segmentSql(Prisma.sql`e.player_key`, input.segment)}`;
  const match = input.event ? eventMatchSql(input.event, true) : Prisma.sql`FALSE`;

  let keyExpr = Prisma.sql`'all'`;
  let keys: SeriesKey[] = [{ key: 'all', label: input.label }];
  if (input.split !== 'none') {
    const column = dimensionSql(input.split);
    const rank = input.event
      ? Prisma.sql`count(*) FILTER (WHERE ${match})`
      : Prisma.sql`count(DISTINCT e.player_key)`;
    const top = await tx.$queryRaw<{ value: string }[]>(Prisma.sql`
      SELECT ${column} AS value
      FROM analytics_events e
      WHERE ${scope} AND ${column} IS NOT NULL
      GROUP BY 1
      HAVING ${rank} > 0
      ORDER BY ${rank} DESC, 1 ASC
      LIMIT ${input.splitLimit}`);
    const values = top.map((row) => row.value);
    keyExpr = Prisma.sql`CASE WHEN ${column} = ANY(${values}::text[]) THEN ${column} ELSE ${OTHER} END`;
    keys = [...values.map((value) => ({ key: value, label: value })), { key: OTHER, label: OTHER }];
  }

  let firstSeenJoin = Prisma.empty;
  let firstSeen = Prisma.sql`NULL::timestamptz`;
  if (input.firstSeen) {
    // analytics_players holds LIVE players only; TEST first-seen times come from the events.
    firstSeenJoin =
      input.environment === 'LIVE'
        ? Prisma.sql`LEFT JOIN analytics_players p
            ON p.org_id = e.org_id AND p.project_id = e.project_id AND p.player_key = e.player_key`
        : Prisma.sql`LEFT JOIN (
            SELECT f.player_key, min(f.occurred_at) AS first_seen_at
            FROM analytics_events f
            WHERE f.org_id = ${input.orgId}::uuid AND f.project_id = ${input.projectId}::uuid
              AND f.environment = 'TEST'::"AnalyticsEnvironment" AND f.player_key IS NOT NULL
            GROUP BY f.player_key
          ) p ON p.player_key = e.player_key`;
    firstSeen = Prisma.sql`p.first_seen_at`;
  }

  const raw = await tx.$queryRaw<RawRow[]>(Prisma.sql`
    SELECT
      CASE WHEN GROUPING(x.bucket) = 1 THEN NULL
        ELSE extract(epoch FROM x.bucket) * 1000 END::float8 AS t,
      x.key,
      count(DISTINCT x.player_key)::int AS users,
      count(DISTINCT x.player_key) FILTER (WHERE x.first_bucket = x.bucket)::int AS new_users,
      count(DISTINCT x.player_key) FILTER (WHERE x.first_bucket < x.bucket)::int AS returning_users,
      count(*)::int AS events,
      count(*) FILTER (WHERE x.category = 'session_start')::int AS sessions,
      count(x.value) FILTER (WHERE x.category = 'session_end')::int AS session_ends,
      coalesce(sum(x.value) FILTER (WHERE x.category = 'session_end'), 0)::float8 AS session_seconds,
      coalesce(sum(x.value) FILTER (WHERE x.category = 'purchase'), 0)::float8 AS revenue,
      count(DISTINCT x.player_key) FILTER (WHERE x.category = 'purchase')::int AS payers,
      count(*) FILTER (WHERE x.category = 'error')::int AS errors,
      count(*) FILTER (WHERE x.matched)::int AS match_count,
      count(DISTINCT x.player_key) FILTER (WHERE x.matched)::int AS match_users,
      coalesce(sum(x.value) FILTER (WHERE x.matched), 0)::float8 AS match_value
    FROM (
      SELECT
        e.player_key, e.category, e.value,
        date_trunc(${input.granularity}::text, e.occurred_at, 'UTC') AS bucket,
        date_trunc(${input.granularity}::text, ${firstSeen}, 'UTC') AS first_bucket,
        ${keyExpr} AS key,
        ${match} AS matched
      FROM analytics_events e
      ${firstSeenJoin}
      WHERE ${scope}
    ) x
    GROUP BY GROUPING SETS ((x.bucket, x.key), (x.key))`);

  const rows = raw.map((r): ComponentRow => ({
    t: r.t,
    key: r.key,
    users: r.users,
    newUsers: r.new_users,
    returningUsers: r.returning_users,
    events: r.events,
    sessions: r.sessions,
    sessionEnds: r.session_ends,
    sessionSeconds: r.session_seconds,
    revenue: r.revenue,
    payers: r.payers,
    errors: r.errors,
    matchCount: r.match_count,
    matchUsers: r.match_users,
    matchValue: r.match_value,
  }));
  const present = new Set(rows.map((row) => row.key));
  return { rows, keys: keys.filter((k) => k.key !== OTHER || present.has(OTHER)) };
}
