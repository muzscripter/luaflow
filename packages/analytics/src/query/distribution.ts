import { AppError, type DistributionQuery, type DistributionResultDto } from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import { bucketEdges, bucketRanges } from './distribution-math.js';
import { segmentSql } from './sql.js';
import { instantRange } from './time.js';

type Metric = DistributionQuery['metric'];

const LIFETIME: Record<Metric, Prisma.Sql> = {
  playtime_seconds: Prisma.sql`p.playtime_seconds::float8`,
  sessions: Prisma.sql`p.sessions::float8`,
  robux_spent: Prisma.sql`p.robux_spent::float8`,
  purchases: Prisma.sql`p.purchases::float8`,
  level: Prisma.sql`CASE WHEN jsonb_typeof(p.attributes -> 'level') = 'number'
    THEN (p.attributes ->> 'level')::float8 END`,
};

const PER_DAY: Record<Exclude<Metric, 'level'>, Prisma.Sql> = {
  playtime_seconds: Prisma.sql`d.playtime_seconds::float8`,
  sessions: Prisma.sql`d.sessions::float8`,
  robux_spent: Prisma.sql`d.robux_spent::float8`,
  purchases: Prisma.sql`d.purchases::float8`,
};

/** All of these are whole numbers except level, which a game may report with decimals. */
const INTEGER: Record<Metric, boolean> = {
  playtime_seconds: true,
  sessions: true,
  robux_spent: true,
  purchases: true,
  level: false,
};

/**
 * How a per-player value is spread: lifetime totals of players active in the range, or one
 * value per player-day. Percentiles use percentile_cont; buckets are equal-width up to p99 with
 * the tail in the last bucket.
 */
export async function computeDistribution(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  query: DistributionQuery,
  segment: Prisma.Sql | null,
): Promise<DistributionResultDto> {
  const notes: string[] = [];
  let values: Prisma.Sql;
  if (query.scope === 'lifetime') {
    const { start, end } = instantRange(query.from, query.to);
    values = Prisma.sql`SELECT ${LIFETIME[query.metric]} AS v FROM analytics_players p
      WHERE p.org_id = ${orgId}::uuid AND p.project_id = ${projectId}::uuid
        AND p.last_seen_at >= ${start.toISOString()}::timestamptz
        AND p.first_seen_at < ${end.toISOString()}::timestamptz
        ${segmentSql(Prisma.sql`p.player_key`, segment)}`;
    notes.push('Lifetime totals of players active in the range.');
  } else {
    if (query.metric === 'level') {
      throw new AppError('validation_failed', 'Level is only kept per player, not per day.', [
        { path: 'scope', message: 'use lifetime for level' },
      ]);
    }
    values = Prisma.sql`SELECT ${PER_DAY[query.metric]} AS v FROM analytics_player_days d
      WHERE d.org_id = ${orgId}::uuid AND d.project_id = ${projectId}::uuid
        AND d.day BETWEEN ${query.from}::date AND ${query.to}::date
        ${segmentSql(Prisma.sql`d.player_key`, segment)}`;
  }
  const cte = Prisma.sql`WITH vals AS (SELECT v FROM (${values}) raw WHERE v IS NOT NULL)`;
  const [stats] = await tx.$queryRaw<
    { n: number; mean: number | null; lo: number | null; hi: number | null; p: number[] | null }[]
  >(Prisma.sql`${cte}
    SELECT count(*)::int AS n, avg(v)::float8 AS mean, min(v)::float8 AS lo, max(v)::float8 AS hi,
      percentile_cont(ARRAY[0.25, 0.5, 0.75, 0.9, 0.99]::float8[]) WITHIN GROUP (ORDER BY v) AS p
    FROM vals`);
  const population = stats?.n ?? 0;
  const p = stats?.p ?? [];
  const percentiles = {
    p25: p[0] ?? null,
    p50: p[1] ?? null,
    p75: p[2] ?? null,
    p90: p[3] ?? null,
    p99: p[4] ?? null,
  };
  if (!stats || population === 0 || stats.lo === null || stats.hi === null) {
    return {
      metric: query.metric,
      population: 0,
      buckets: [],
      percentiles,
      mean: null,
      meta: { isDemo: false, notes },
    };
  }

  const integer = INTEGER[query.metric];
  const edges = bucketEdges(
    stats.lo,
    percentiles.p99 ?? stats.hi,
    stats.hi,
    query.buckets,
    integer,
  );
  const counts = await tx.$queryRaw<{ b: number; count: number }[]>(Prisma.sql`${cte}
    SELECT width_bucket(v, ${edges}::float8[])::int AS b, count(*)::int AS count
    FROM vals GROUP BY 1`);
  const byIndex = new Map(counts.map((c) => [c.b, c.count]));
  const buckets = bucketRanges(edges, stats.hi, integer).map((range, i) => {
    // width_bucket numbers buckets from 1; values below the first edge (none here) would be 0.
    const count = byIndex.get(i + 1) ?? 0;
    return { ...range, count, share: count / population };
  });
  return {
    metric: query.metric,
    population,
    buckets,
    percentiles,
    mean: stats.mean,
    meta: { isDemo: false, notes },
  };
}
