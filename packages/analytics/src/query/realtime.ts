import type { EventCategory, RealtimeDto } from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import { assembleSeries } from './sdk-math.js';
import { scanEvents } from './sdk-series.js';
import { eventScope } from './sql.js';
import { HOUR_MS, bucketStarts, truncate } from './time.js';

const ACTIVE_WINDOW_MS = 5 * 60_000;
const TOP = 10;

/** The last 5 minutes and the last 24 hours (hourly) of one environment's SDK events. */
export async function computeRealtime(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  environment: 'LIVE' | 'TEST',
  now: Date,
): Promise<RealtimeDto> {
  const end = new Date(truncate(now, 'hour').getTime() + HOUR_MS);
  const start = new Date(end.getTime() - 24 * HOUR_MS);
  const recent = new Date(now.getTime() - ACTIVE_WINDOW_MS);
  const nowScope = eventScope(orgId, projectId, environment, recent, end);
  const dayScope = eventScope(orgId, projectId, environment, start, end);

  const [active] = await tx.$queryRaw<{ n: number }[]>(Prisma.sql`
    SELECT count(DISTINCT e.player_key)::int AS n FROM analytics_events e WHERE ${nowScope}`);
  const { rows } = await scanEvents(tx, {
    orgId,
    projectId,
    environment,
    start,
    end,
    granularity: 'hour',
    split: 'none',
    splitLimit: 1,
    filters: [],
    firstSeen: true,
    segment: null,
    label: 'all',
  });
  const buckets = bucketStarts(start, end, 'hour');
  const series = (metric: Parameters<typeof assembleSeries>[0], label: string) => {
    const [one] = assembleSeries(metric, rows, [{ key: 'all', label }], buckets);
    return one ?? { key: 'all', label, points: [], total: null };
  };
  // Events of any kind (sdk.event_count counts one chosen event, so it does not fit here).
  const allEvents = {
    key: 'all',
    label: 'Events',
    points: buckets.map((bucket) => ({
      t: bucket.toISOString(),
      value: rows.find((r) => r.t === bucket.getTime())?.events ?? 0,
      status: null,
    })),
    total: rows.find((r) => r.t === null)?.events ?? 0,
  };

  const topEvents = await tx.$queryRaw<{ category: EventCategory; name: string; count: number }[]>(
    Prisma.sql`SELECT e.category, e.name, count(*)::int AS count FROM analytics_events e
      WHERE ${dayScope} GROUP BY e.category, e.name ORDER BY count DESC, e.name ASC LIMIT ${TOP}`,
  );
  const byPlaceVersion = await tx.$queryRaw<{ place_version: number | null; users: number }[]>(
    Prisma.sql`SELECT e.place_version, count(DISTINCT e.player_key)::int AS users
      FROM analytics_events e WHERE ${nowScope}
      GROUP BY e.place_version ORDER BY users DESC LIMIT ${TOP}`,
  );
  const recentErrors = await tx.$queryRaw<{ name: string; count: number; last_at: number }[]>(
    Prisma.sql`SELECT e.name, count(*)::int AS count,
        (extract(epoch FROM max(e.occurred_at)) * 1000)::float8 AS last_at
      FROM analytics_events e WHERE ${dayScope} AND e.category = 'error'
      GROUP BY e.name ORDER BY count DESC, e.name ASC LIMIT ${TOP}`,
  );
  const settings = await tx.analyticsSettings.findFirst({
    where: { orgId, projectId },
    select: { lastEventAt: true, lastTestEventAt: true },
  });
  const lastEventAt = environment === 'LIVE' ? settings?.lastEventAt : settings?.lastTestEventAt;

  return {
    environment,
    activeNow: active?.n ?? 0,
    last24h: {
      activeUsers: series('sdk.active_users', 'Active users'),
      newUsers: series('sdk.new_users', 'New users'),
      returningUsers: series('sdk.returning_users', 'Returning users'),
      revenue: series('sdk.revenue_robux', 'Revenue (Robux)'),
      events: allEvents,
    },
    topEvents,
    byPlaceVersion: byPlaceVersion.map((r) => ({ placeVersion: r.place_version, users: r.users })),
    recentErrors: recentErrors.map((r) => ({
      name: r.name,
      count: r.count,
      lastAt: new Date(r.last_at).toISOString(),
    })),
    lastEventAt: lastEventAt?.toISOString() ?? null,
    generatedAt: now.toISOString(),
  };
}
