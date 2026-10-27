import type {
  ExperimentMetric,
  ExperimentPlanDto,
  ExperimentPlanRequest,
} from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import {
  METRIC_LABELS,
  MIN_RUN_DAYS,
  metricSample,
  requiredPerVariantFor,
  type VariantAggregate,
} from './results.js';

/** Days of history the estimate reads. */
export const PLAN_WINDOW_DAYS = 28;
const DAY_MS = 86_400_000;

/** Extra days after the last player joins before their metric can be read. */
const METRIC_LAG: Record<ExperimentMetric, number> = {
  d1_retention: 2,
  d7_retention: 8,
  sessions_per_user: 0,
  playtime_per_user: 0,
  payer_conversion: 0,
  revenue_per_user: 0,
  error_rate: 0,
};

export interface Baseline {
  aggregate: VariantAggregate;
  /** reach[k] = distinct players first seen in the window by day k + 1. */
  reach: number[];
}

/**
 * Sizes a test from recent traffic. Pure. The baseline treats every player's first day in the
 * window as their "exposure", so it is the closest stand-in for what a test would have seen.
 */
export function estimatePlan(input: ExperimentPlanRequest, baseline: Baseline): ExperimentPlanDto {
  const { primaryMetric, plannedMde, variants, enrollmentPercent } = input;
  const sample = metricSample(baseline.aggregate, primaryMetric);
  const users = sample.sample.n;
  const mean =
    users === 0
      ? null
      : sample.kind === 'proportion'
        ? sample.sample.successes / users
        : sample.sample.sum / users;
  const required = requiredPerVariantFor(primaryMetric, baseline.aggregate, plannedMde);
  const reach28d = baseline.reach.at(-1) ?? 0;
  const label = METRIC_LABELS[primaryMetric];
  const pct = `${Math.round(plannedMde * 1000) / 10}%`;
  let estimatedDays: number | null = null;
  let summary: string;
  if (required === null) {
    summary =
      users < 30
        ? `Too little ShipLua SDK data for ${label} in the last ${PLAN_WINDOW_DAYS} days (${users} players) to size the test. Install the SDK or wait for more players before planning a run time.`
        : `${label} has no spread to size against (for example 0% or 100%), so ShipLua cannot estimate the players needed.`;
  } else {
    const needed = Math.ceil((required * variants * 100) / enrollmentPercent);
    const day = baseline.reach.findIndex((count) => count >= needed);
    if (day === -1) {
      summary = `Detecting a ${pct} change in ${label} needs about ${required.toLocaleString('en-US')} players per variant (${needed.toLocaleString('en-US')} in total). The last ${PLAN_WINDOW_DAYS} days brought ${reach28d.toLocaleString('en-US')}, so the test would run longer than four weeks. Test a bigger change, use fewer variants, or enroll more players.`;
    } else {
      estimatedDays = Math.max(MIN_RUN_DAYS, day + 1 + METRIC_LAG[primaryMetric]);
      summary = `Detecting a ${pct} change in ${label} needs about ${required.toLocaleString('en-US')} players per variant. At the last ${PLAN_WINDOW_DAYS} days' traffic that takes about ${estimatedDays} days${estimatedDays === MIN_RUN_DAYS ? ' (never under a full week, so weekday and weekend players are both in)' : ''}. Traffic changes, so treat this as an estimate and keep the end date rather than stopping at the first good-looking day.`;
    }
  }
  return {
    primaryMetric,
    plannedMde,
    variants,
    enrollmentPercent,
    baseline: { mean, users },
    requiredPerVariant: required,
    reach28d,
    estimatedDays,
    summary,
  };
}

interface BaselineRow {
  exposed: number;
  d1_n: number;
  d1_x: number;
  d7_n: number;
  d7_x: number;
  sessions_sum: number;
  sessions_sq: number;
  playtime_sum: number;
  playtime_sq: number;
  robux_sum: number;
  robux_sq: number;
  payers: number;
  errors: number;
}

/** The last 28 full days of SDK data as one "variant", plus the cumulative reach per day. */
export async function loadBaseline(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  now: Date,
): Promise<Baseline> {
  const today = new Date(now.toISOString().slice(0, 10) + 'T00:00:00Z');
  const from = new Date(today.getTime() - PLAN_WINDOW_DAYS * DAY_MS);
  const fromDay = from.toISOString().slice(0, 10);
  const todayDay = today.toISOString().slice(0, 10);
  const [row] = await tx.$queryRaw<BaselineRow[]>(Prisma.sql`
    WITH x AS (
      SELECT pd.player_key, MIN(pd.day) AS d0
      FROM analytics_player_days pd
      WHERE pd.org_id = ${orgId}::uuid AND pd.project_id = ${projectId}::uuid
        AND pd.day >= ${fromDay}::date AND pd.day < ${todayDay}::date
      GROUP BY pd.player_key
    ),
    m AS (
      SELECT x.player_key, x.d0,
             COALESCE(SUM(pd.sessions), 0)::float8 AS sessions,
             COALESCE(SUM(pd.playtime_seconds), 0)::float8 AS playtime,
             COALESCE(SUM(pd.robux_spent), 0)::float8 AS robux,
             COALESCE(BOOL_OR(pd.day = x.d0 + 1), false) AS r1,
             COALESCE(BOOL_OR(pd.day = x.d0 + 7), false) AS r7
      FROM x
      JOIN analytics_player_days pd
        ON pd.org_id = ${orgId}::uuid AND pd.project_id = ${projectId}::uuid
       AND pd.player_key = x.player_key AND pd.day >= x.d0 AND pd.day < ${todayDay}::date
      GROUP BY x.player_key, x.d0
    )
    SELECT COUNT(*)::int AS exposed,
           COUNT(*) FILTER (WHERE m.d0 + 1 < ${todayDay}::date)::int AS d1_n,
           COUNT(*) FILTER (WHERE m.d0 + 1 < ${todayDay}::date AND m.r1)::int AS d1_x,
           COUNT(*) FILTER (WHERE m.d0 + 7 < ${todayDay}::date)::int AS d7_n,
           COUNT(*) FILTER (WHERE m.d0 + 7 < ${todayDay}::date AND m.r7)::int AS d7_x,
           COALESCE(SUM(m.sessions), 0)::float8 AS sessions_sum,
           COALESCE(SUM(m.sessions * m.sessions), 0)::float8 AS sessions_sq,
           COALESCE(SUM(m.playtime), 0)::float8 AS playtime_sum,
           COALESCE(SUM(m.playtime * m.playtime), 0)::float8 AS playtime_sq,
           COALESCE(SUM(m.robux), 0)::float8 AS robux_sum,
           COALESCE(SUM(m.robux * m.robux), 0)::float8 AS robux_sq,
           COUNT(*) FILTER (WHERE m.robux > 0)::int AS payers,
           COUNT(*) FILTER (WHERE EXISTS (
             SELECT 1 FROM analytics_events ev
             WHERE ev.org_id = ${orgId}::uuid AND ev.project_id = ${projectId}::uuid
               AND ev.environment = 'LIVE' AND ev.category = 'error'
               AND ev.player_key = m.player_key
               AND ev.occurred_at >= m.d0::timestamptz AND ev.occurred_at < ${today}::timestamptz
           ))::int AS errors
    FROM m`);
  const days = await tx.$queryRaw<{ day_offset: number; players: number }[]>(Prisma.sql`
    SELECT (d0 - ${fromDay}::date)::int AS day_offset, COUNT(*)::int AS players
    FROM (
      SELECT MIN(pd.day) AS d0
      FROM analytics_player_days pd
      WHERE pd.org_id = ${orgId}::uuid AND pd.project_id = ${projectId}::uuid
        AND pd.day >= ${fromDay}::date AND pd.day < ${todayDay}::date
      GROUP BY pd.player_key
    ) firsts
    GROUP BY 1`);
  const perDay = new Array<number>(PLAN_WINDOW_DAYS).fill(0);
  for (const d of days)
    if (d.day_offset >= 0 && d.day_offset < PLAN_WINDOW_DAYS) perDay[d.day_offset] = d.players;
  let total = 0;
  const reach = perDay.map((n) => (total += n));
  const r = row ?? {
    exposed: 0,
    d1_n: 0,
    d1_x: 0,
    d7_n: 0,
    d7_x: 0,
    sessions_sum: 0,
    sessions_sq: 0,
    playtime_sum: 0,
    playtime_sq: 0,
    robux_sum: 0,
    robux_sq: 0,
    payers: 0,
    errors: 0,
  };
  return {
    reach,
    aggregate: {
      variantKey: 'baseline',
      exposed: r.exposed,
      d1: { n: r.d1_n, successes: r.d1_x },
      d7: { n: r.d7_n, successes: r.d7_x },
      sessions: { n: r.exposed, sum: r.sessions_sum, sumSquares: r.sessions_sq },
      playtime: { n: r.exposed, sum: r.playtime_sum, sumSquares: r.playtime_sq },
      revenue: { n: r.exposed, sum: r.robux_sum, sumSquares: r.robux_sq },
      payers: { n: r.exposed, successes: r.payers },
      errors: { n: r.exposed, successes: r.errors },
    },
  };
}
