import type { AnalyticsQuery, EventCategory } from '@luaflow/contracts';
import { Prisma } from '@luaflow/db';
import { likeLiteral, nameMatch } from './event-match.js';

// Every fragment here is built with Prisma.sql, so values are always bound parameters. Column
// names come from the fixed maps below, never from request text.

export type Dimension = 'platform' | 'country' | 'build' | 'place_version';

const EVENT_DIMENSION: Record<Dimension, Prisma.Sql> = {
  platform: Prisma.sql`e.platform`,
  country: Prisma.sql`e.country::text`,
  build: Prisma.sql`e.build`,
  place_version: Prisma.sql`e.place_version::text`,
};

/** The column of analytics_events (alias e) a dimension reads. */
export function dimensionSql(dimension: Dimension): Prisma.Sql {
  return EVENT_DIMENSION[dimension];
}

/** Tenant and experience scope of analytics_events (alias e); every events query starts here. */
export function eventScope(
  orgId: string,
  projectId: string,
  environment: 'LIVE' | 'TEST',
  start: Date,
  end: Date,
): Prisma.Sql {
  return Prisma.sql`e.org_id = ${orgId}::uuid
    AND e.project_id = ${projectId}::uuid
    AND e.environment = ${environment}::"AnalyticsEnvironment"
    AND e.occurred_at >= ${start.toISOString()}::timestamptz
    AND e.occurred_at < ${end.toISOString()}::timestamptz`;
}

/** AND-ed dimension filters ("not in" keeps rows where the dimension is unknown). */
export function filtersSql(filters: AnalyticsQuery['filters']): Prisma.Sql {
  if (filters.length === 0) return Prisma.empty;
  const parts = filters.map((filter) => {
    const column = dimensionSql(filter.dimension);
    return filter.op === 'in'
      ? Prisma.sql`AND ${column} = ANY(${filter.values}::text[])`
      : Prisma.sql`AND (${column} IS NULL OR NOT (${column} = ANY(${filter.values}::text[])))`;
  });
  return Prisma.join(parts, ' ');
}

/**
 * Matches the event category and name (columns `category` and `name` of the row in scope).
 * See event-match.ts for the name rules.
 */
export function eventMatchSql(
  event: { category: EventCategory; name?: string | undefined },
  hierarchical: boolean,
): Prisma.Sql {
  if (!event.name) return Prisma.sql`(category = ${event.category})`;
  const match = nameMatch(event.name, hierarchical);
  switch (match.kind) {
    case 'exact':
      return Prisma.sql`(category = ${event.category} AND name = ${match.name})`;
    case 'prefix':
      return Prisma.sql`(category = ${event.category} AND name LIKE ${`${likeLiteral(match.prefix)}%`} ESCAPE '\\')`;
    case 'self_or_children':
      return Prisma.sql`(category = ${event.category} AND (name = ${match.name} OR name LIKE ${`${likeLiteral(match.name)}:%`} ESCAPE '\\'))`;
  }
}

/** `AND <column> IN (<segment members>)`, or nothing. */
export function segmentSql(column: Prisma.Sql, members: Prisma.Sql | null): Prisma.Sql {
  return members ? Prisma.sql`AND ${column} IN (${members})` : Prisma.empty;
}
