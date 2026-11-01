import {
  AppError,
  type SegmentDefinition,
  type SegmentField,
  type SegmentNode,
} from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';

/**
 * Compiles a validated segment definition into a WHERE fragment over `analytics_players p`.
 * Every value is a bound parameter (Prisma.sql); only column names from the allow-list below
 * and fixed keywords are written into the SQL text.
 */

const DAY_MS = 86_400_000;

type FieldKind = 'number' | 'boolean' | 'string';

/** Allow-listed fields: SQL expression and kind. Nothing outside this map reaches the SQL. */
const FIELDS: Record<SegmentField, { kind: FieldKind; sql: (now: Date) => Prisma.Sql }> = {
  sessions: { kind: 'number', sql: () => Prisma.sql`p.sessions` },
  playtime_seconds: { kind: 'number', sql: () => Prisma.sql`p.playtime_seconds` },
  purchases: { kind: 'number', sql: () => Prisma.sql`p.purchases` },
  robux_spent: { kind: 'number', sql: () => Prisma.sql`p.robux_spent` },
  is_payer: { kind: 'boolean', sql: () => Prisma.sql`(p.robux_spent > 0)` },
  // Whole days since the player was first or last seen, relative to `now`.
  first_seen_days_ago: {
    kind: 'number',
    sql: (now) =>
      Prisma.sql`FLOOR(EXTRACT(EPOCH FROM (${now}::timestamptz - p.first_seen_at)) / 86400)`,
  },
  last_seen_days_ago: {
    kind: 'number',
    sql: (now) =>
      Prisma.sql`FLOOR(EXTRACT(EPOCH FROM (${now}::timestamptz - p.last_seen_at)) / 86400)`,
  },
  country: { kind: 'string', sql: () => Prisma.sql`p.country::text` },
  platform: { kind: 'string', sql: () => Prisma.sql`p.platform` },
  last_build: { kind: 'string', sql: () => Prisma.sql`p.last_build` },
  // The game reports its progression level as an attribute; non-numeric values never match.
  level: {
    kind: 'number',
    sql: () =>
      Prisma.sql`(CASE WHEN (p.attributes->>'level') ~ '^-?[0-9]{1,12}(\\.[0-9]{1,6})?$' THEN (p.attributes->>'level')::numeric END)`,
  },
};

export interface SegmentScope {
  orgId: string;
  projectId: string;
  now: Date;
}

function invalid(path: string, message: string): AppError {
  return new AppError('validation_failed', message, [{ path, message }]);
}

/** Escapes LIKE wildcards so a "Prefix:*" name only matches that literal prefix. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function compileCondition(
  node: Extract<SegmentNode, { type: 'condition' }>,
  scope: SegmentScope,
  path: string,
): Prisma.Sql {
  const field = FIELDS[node.field];
  const column = field.sql(scope.now);
  const { operator, value } = node;
  switch (field.kind) {
    case 'boolean': {
      if (typeof value !== 'boolean' || (operator !== 'eq' && operator !== 'neq')) {
        throw invalid(path, `${node.field} takes "is" or "is not" with true or false.`);
      }
      const wanted = operator === 'eq' ? value : !value;
      return wanted ? column : Prisma.sql`NOT ${column}`;
    }
    case 'number': {
      if (typeof value !== 'number') throw invalid(path, `${node.field} needs a number.`);
      const v = Prisma.sql`${value}::numeric`;
      switch (operator) {
        case 'gt':
          return Prisma.sql`${column} > ${v}`;
        case 'gte':
          return Prisma.sql`${column} >= ${v}`;
        case 'lt':
          return Prisma.sql`${column} < ${v}`;
        case 'lte':
          return Prisma.sql`${column} <= ${v}`;
        case 'eq':
          return Prisma.sql`${column} = ${v}`;
        case 'neq':
          return Prisma.sql`${column} IS DISTINCT FROM ${v}`;
        default:
          throw invalid(path, `${node.field} cannot use "${operator}".`);
      }
    }
    case 'string': {
      const normalize = (s: string) => (node.field === 'country' ? s.toUpperCase() : s);
      if (operator === 'in' || operator === 'not_in') {
        if (!Array.isArray(value)) throw invalid(path, `${node.field} needs a list of values.`);
        const list = Prisma.join(value.map((s) => Prisma.sql`${normalize(s)}::text`));
        return operator === 'in'
          ? Prisma.sql`${column} IN (${list})`
          : Prisma.sql`(${column} IS NULL OR ${column} NOT IN (${list}))`;
      }
      if (typeof value !== 'string') throw invalid(path, `${node.field} needs a text value.`);
      if (operator === 'eq') return Prisma.sql`${column} = ${normalize(value)}::text`;
      if (operator === 'neq') {
        return Prisma.sql`${column} IS DISTINCT FROM ${normalize(value)}::text`;
      }
      throw invalid(path, `${node.field} can only be compared with is, is not, in or not in.`);
    }
  }
}

function compileEvent(
  node: Extract<SegmentNode, { type: 'event' }>,
  scope: SegmentScope,
): Prisma.Sql {
  const since = new Date(scope.now.getTime() - node.withinDays * DAY_MS);
  const nameMatch = node.name.endsWith(':*')
    ? Prisma.sql`e.name LIKE ${`${escapeLike(node.name.slice(0, -1))}%`} ESCAPE '\\'`
    : Prisma.sql`e.name = ${node.name}`;
  const hits = Prisma.sql`SELECT 1 FROM analytics_events e
    WHERE e.org_id = ${scope.orgId}::uuid AND e.project_id = ${scope.projectId}::uuid
      AND e.environment = 'LIVE' AND e.player_key = p.player_key
      AND e.category = ${node.category} AND ${nameMatch}
      AND e.occurred_at >= ${since}::timestamptz AND e.occurred_at <= ${scope.now}::timestamptz`;
  // "At least once" is EXISTS / NOT EXISTS, which Postgres can run as one semi- or anti-join
  // over the (project, category, name, time) index instead of a lookup per player.
  if (node.minCount === 1) {
    return node.operator === 'did'
      ? Prisma.sql`EXISTS (${hits})`
      : Prisma.sql`NOT EXISTS (${hits})`;
  }
  // Count at most minCount rows: enough to decide, and cheap for heavy players.
  const count = Prisma.sql`(SELECT COUNT(*) FROM (${hits} LIMIT ${node.minCount}::int) hits)`;
  return node.operator === 'did'
    ? Prisma.sql`${count} >= ${node.minCount}::int`
    : Prisma.sql`${count} < ${node.minCount}::int`;
}

function compileNode(node: SegmentNode, scope: SegmentScope, path: string): Prisma.Sql {
  switch (node.type) {
    case 'condition':
      return compileCondition(node, scope, path);
    case 'event':
      return compileEvent(node, scope);
    case 'group': {
      const parts = node.conditions.map((child, i) =>
        compileNode(child, scope, `${path}.conditions.${i}`),
      );
      return Prisma.sql`(${Prisma.join(parts, node.op === 'and' ? ' AND ' : ' OR ')})`;
    }
  }
}

/**
 * WHERE fragment for players of one experience in the segment. Throws `validation_failed` for
 * field/operator/value combinations the schema alone cannot rule out.
 */
export function compileSegment(definition: SegmentDefinition, scope: SegmentScope): Prisma.Sql {
  const tree = compileNode(definition, scope, 'definition');
  return Prisma.sql`p.org_id = ${scope.orgId}::uuid AND p.project_id = ${scope.projectId}::uuid AND ${tree}`;
}

/** Checks a definition compiles, so a bad one is refused when saved rather than when used. */
export function assertSegmentCompiles(definition: SegmentDefinition): void {
  compileSegment(definition, {
    orgId: '00000000-0000-0000-0000-000000000000',
    projectId: '00000000-0000-0000-0000-000000000000',
    now: new Date(0),
  });
}

/** Players in the segment, and of those, players seen in the last 30 days. */
export async function countSegment(
  tx: TransactionClient,
  definition: SegmentDefinition,
  scope: SegmentScope,
): Promise<{ size: number; activeMatching: number; activePlayers: number }> {
  const where = compileSegment(definition, scope);
  const activeSince = new Date(scope.now.getTime() - 30 * DAY_MS);
  const [row] = await tx.$queryRaw<{ size: number; active_matching: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS size,
           COUNT(*) FILTER (WHERE p.last_seen_at >= ${activeSince}::timestamptz)::int AS active_matching
    FROM analytics_players p WHERE ${where}`);
  const [active] = await tx.$queryRaw<{ n: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS n FROM analytics_players p
    WHERE p.org_id = ${scope.orgId}::uuid AND p.project_id = ${scope.projectId}::uuid
      AND p.last_seen_at >= ${activeSince}::timestamptz`);
  return {
    size: row?.size ?? 0,
    activeMatching: row?.active_matching ?? 0,
    activePlayers: active?.n ?? 0,
  };
}

/**
 * Which of `playerKeys` are in the segment now. Players shipLua has not seen yet (no
 * analytics_players row) are never members, even of "did not" segments.
 */
export async function segmentMembers(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  definition: SegmentDefinition,
  playerKeys: readonly string[],
  now: Date = new Date(),
): Promise<Set<string>> {
  const keys = [...new Set(playerKeys)];
  if (keys.length === 0) return new Set();
  const where = compileSegment(definition, { orgId, projectId, now });
  const rows = await tx.$queryRaw<{ player_key: string }[]>(Prisma.sql`
    SELECT p.player_key FROM analytics_players p
    WHERE p.player_key IN (${Prisma.join(keys)}) AND ${where}`);
  return new Set(rows.map((r) => r.player_key));
}
