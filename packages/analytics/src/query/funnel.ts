import type { FunnelQuery, FunnelResultDto } from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import { aggregateJourneys, evaluateJourney, type PlayerJourney } from './funnel-math.js';
import { eventMatchSql, eventScope, segmentSql } from './sql.js';
import { HOUR_MS, instantRange } from './time.js';

/** Funnels look at this many players with a first step at most (lowest pseudonymous ids first). */
export const MAX_FUNNEL_PLAYERS = 200_000;
/** Per player and step, only the earliest events are read. */
const MAX_TIMES_PER_STEP = 50;
const SPLIT_GROUPS = 5;
const OTHER = 'Other';

/** Most recent cohorts returned by a start_day / start_week split. */
export const MAX_FUNNEL_COHORTS = 60;
const DAY_MS = 86_400_000;

type CohortSplit = 'start_day' | 'start_week';
type PlayerSplit = Exclude<FunnelQuery['split'], 'none' | CohortSplit>;

/** UTC day of a journey's first step, or the Monday of its UTC week. */
export function cohortKey(startMs: number, split: CohortSplit): string {
  const day = Math.floor(startMs / DAY_MS) * DAY_MS;
  if (split === 'start_day') return new Date(day).toISOString().slice(0, 10);
  const weekday = (new Date(day).getUTCDay() + 6) % 7;
  return new Date(day - weekday * DAY_MS).toISOString().slice(0, 10);
}

/** Groups journeys by when step 1 happened, oldest first, keeping the latest cohorts. */
export function cohortGroups(
  journeys: Iterable<PlayerJourney>,
  split: CohortSplit,
): { groups: { key: string; journeys: PlayerJourney[] }[]; truncated: boolean } {
  const byKey = new Map<string, PlayerJourney[]>();
  for (const journey of journeys) {
    const start = journey.times[0];
    if (journey.reached < 1 || start === undefined) continue;
    const key = cohortKey(start, split);
    const list = byKey.get(key) ?? [];
    list.push(journey);
    byKey.set(key, list);
  }
  const keys = [...byKey.keys()].sort();
  const kept = keys.slice(-MAX_FUNNEL_COHORTS);
  return {
    groups: kept.map((key) => ({ key, journeys: byKey.get(key) ?? [] })),
    truncated: kept.length < keys.length,
  };
}

const PLAYER_SPLIT: Record<PlayerSplit, Prisma.Sql> = {
  platform: Prisma.sql`p.platform`,
  country: Prisma.sql`p.country::text`,
  build: Prisma.sql`p.last_build`,
};

export async function computeFunnel(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  query: FunnelQuery,
  segment: Prisma.Sql | null,
): Promise<FunnelResultDto> {
  const { steps, windowHours, ordered } = query.definition;
  const { start, end } = instantRange(query.from, query.to);
  const windowMs = windowHours * HOUR_MS;
  const notes: string[] = [];
  const first = steps[0];
  if (!first) return { groups: [], meta: { isDemo: false, notes } };

  const starterScope = Prisma.sql`${eventScope(orgId, projectId, 'LIVE', start, end)}
    AND e.player_key IS NOT NULL AND ${eventMatchSql(first, false)}
    ${segmentSql(Prisma.sql`e.player_key`, segment)}`;
  const [{ starters } = { starters: 0 }] = await tx.$queryRaw<{ starters: number }[]>(Prisma.sql`
    SELECT count(*)::int AS starters FROM (
      SELECT DISTINCT e.player_key FROM analytics_events e WHERE ${starterScope}
      LIMIT ${MAX_FUNNEL_PLAYERS + 1}
    ) s`);
  if (starters > MAX_FUNNEL_PLAYERS) {
    notes.push(
      `Only the first ${MAX_FUNNEL_PLAYERS.toLocaleString('en-US')} players who started the funnel were counted.`,
    );
  }

  const stepScope = eventScope(orgId, projectId, 'LIVE', start, new Date(end.getTime() + windowMs));
  const perStep = steps.map(
    (step, i) => Prisma.sql`
      SELECT e.player_key, ${i}::int AS step,
        (array_agg((extract(epoch FROM e.occurred_at) * 1000)::float8 ORDER BY e.occurred_at))[1:${MAX_TIMES_PER_STEP}::int] AS times
      FROM analytics_events e JOIN starters s ON s.player_key = e.player_key
      WHERE ${stepScope} AND ${eventMatchSql(step, false)}
      GROUP BY e.player_key`,
  );
  const startersCte = Prisma.sql`WITH starters AS (
      SELECT DISTINCT e.player_key FROM analytics_events e WHERE ${starterScope}
      ORDER BY e.player_key LIMIT ${MAX_FUNNEL_PLAYERS}
    )`;
  const rows = await tx.$queryRaw<{ player_key: string; step: number; times: number[] }[]>(
    Prisma.sql`${startersCte} ${Prisma.join(perStep, ' UNION ALL ')}`,
  );

  const timesByPlayer = new Map<string, number[][]>();
  for (const row of rows) {
    let list = timesByPlayer.get(row.player_key);
    if (!list) {
      list = steps.map(() => []);
      timesByPlayer.set(row.player_key, list);
    }
    list[row.step] = row.times;
  }
  const journeys = new Map<string, PlayerJourney>();
  for (const [player, times] of timesByPlayer) {
    journeys.set(
      player,
      evaluateJourney(times, {
        windowMs,
        ordered,
        startMin: start.getTime(),
        startMax: end.getTime(),
      }),
    );
  }
  const labels = steps.map((step) => step.label ?? `${step.category} ${step.name}`);
  const groups: FunnelResultDto['groups'] = [
    {
      key: 'all',
      label: 'All players',
      steps: aggregateJourneys([...journeys.values()], labels, ordered),
    },
  ];

  if (query.split === 'start_day' || query.split === 'start_week') {
    const { groups: cohorts, truncated } = cohortGroups(journeys.values(), query.split);
    for (const cohort of cohorts) {
      groups.push({
        key: cohort.key,
        label: query.split === 'start_week' ? `Week of ${cohort.key}` : cohort.key,
        steps: aggregateJourneys(cohort.journeys, labels, ordered),
      });
    }
    if (truncated) notes.push(`Only the latest ${MAX_FUNNEL_COHORTS} cohorts are shown.`);
  } else if (query.split !== 'none') {
    const column = PLAYER_SPLIT[query.split];
    const attrs = await tx.$queryRaw<{ player_key: string; value: string | null }[]>(Prisma.sql`
      ${startersCte}
      SELECT p.player_key, ${column} AS value
      FROM analytics_players p JOIN starters s ON s.player_key = p.player_key
      WHERE p.org_id = ${orgId}::uuid AND p.project_id = ${projectId}::uuid`);
    const valueOf = new Map(attrs.map((a) => [a.player_key, a.value]));
    const counts = new Map<string, number>();
    for (const player of journeys.keys()) {
      const value = valueOf.get(player);
      if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    const top = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, SPLIT_GROUPS)
      .map(([value]) => value);
    const buckets = new Map<string, PlayerJourney[]>([...top, OTHER].map((k) => [k, []]));
    for (const [player, journey] of journeys) {
      const value = valueOf.get(player);
      buckets.get(value && top.includes(value) ? value : OTHER)?.push(journey);
    }
    for (const [key, list] of buckets) {
      if (list.length === 0) continue;
      groups.push({ key, label: key, steps: aggregateJourneys(list, labels, ordered) });
    }
  }
  return { groups, meta: { isDemo: false, notes } };
}
