import { AppError, MetricIdSchema, type AnomalyDto, type MetricSource } from '@luaflow/contracts';
import { Prisma, withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { metricDefinition } from '../metrics.js';
import {
  DECLINE_METRICS,
  DEFAULT_DECLINE,
  anomalyImpact,
  detectDay,
  detectDecline,
  type DailyPoint,
  type Detection,
} from './anomaly-math.js';
import { asFraction } from './retention-math.js';
import { ROBLOX_GRANULARITY } from './roblox-series.js';
import { DAY_MS, addDays, dayString } from './time.js';
import { assertProject, type AnalyticsAuthorizer } from './types.js';

const NOT_FOUND = 'That anomaly was not found.';
const LIST_LIMIT = 100;
/** History read per metric: the 28-day window plus the days being scored. */
const LOOKBACK_DAYS = 35;
/** The most recent complete days scored on each run (so a missed day is caught up). */
const SCORED_DAYS = 3;

const ROBLOX_WATCHED = [
  'DailyActiveUsers',
  'DailyRevenue',
  'ForwardD1Retention',
  'ClientCrashRate15m',
] as const;
const SDK_WATCHED = ['sdk.active_users', 'sdk.revenue_robux', 'sdk.errors'] as const;
const RETENTION = new Set<string>(['ForwardD1Retention']);
/** Watched week against week (see DECLINE_METRICS); one alert per decline, not one per day. */
const ROBLOX_DECLINE = [...DECLINE_METRICS];

type Status = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
type Row = Awaited<ReturnType<TransactionClient['analyticsAnomaly']['findFirstOrThrow']>>;

function definitionOf(metric: string) {
  const parsed = MetricIdSchema.safeParse(metric);
  return parsed.success ? metricDefinition(parsed.data) : null;
}

function toDto(row: Row): AnomalyDto {
  const definition = definitionOf(row.metric);
  const direction = row.direction === 'down' ? 'down' : 'up';
  return {
    id: row.id,
    source: row.source === 'roblox' ? 'roblox' : 'sdk',
    metric: row.metric,
    label: definition?.label ?? row.metric,
    day: dayString(row.day),
    value: row.value,
    expected: row.expected,
    score: row.score,
    direction,
    impact: anomalyImpact(definition?.better ?? 'neutral', direction),
    status: row.status,
    detectedAt: row.detectedAt.toISOString(),
    kind: DECLINE_METRICS.has(row.metric) ? 'decline' : 'day',
  };
}

/**
 * Unusual days in an experience's daily metrics, found by a robust z-score against the
 * trailing 28 days (see anomaly-math.ts). The worker runs detect() once a day; members list
 * anomalies and mark them acknowledged or resolved.
 */
export class AnomaliesService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: AnalyticsAuthorizer,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async list(
    ctx: MembershipContext,
    projectId: string,
    filter: { status?: Status | undefined } = {},
  ): Promise<AnomalyDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      const rows = await tx.analyticsAnomaly.findMany({
        where: { orgId, projectId, ...(filter.status ? { status: filter.status } : {}) },
        orderBy: [{ day: 'desc' }, { detectedAt: 'desc' }],
        take: LIST_LIMIT,
      });
      return rows.map(toDto);
    });
  }

  async update(
    ctx: MembershipContext,
    projectId: string,
    anomalyId: string,
    input: { status: Status },
  ): Promise<AnomalyDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      const existing = await tx.analyticsAnomaly.findFirst({
        where: { orgId, projectId, id: anomalyId },
      });
      if (!existing) throw new AppError('not_found', NOT_FOUND);
      const row = await tx.analyticsAnomaly.update({
        where: { id: existing.id },
        data: { status: input.status },
      });
      return toDto(row);
    });
  }

  /**
   * Scores the latest complete days of the watched metrics and records anomalies. A day found
   * again keeps its status (an acknowledged anomaly is not reopened). Returns how many were
   * recorded. Runs as the system (worker), scoped to one org and experience.
   */
  async detect(orgId: string, projectId: string): Promise<number> {
    const now = this.clock();
    const today = dayString(now);
    const since = addDays(today, -LOOKBACK_DAYS);
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      const found: { source: MetricSource; metric: string; detection: Detection }[] = [];

      for (const metric of ROBLOX_WATCHED) {
        const rows = await tx.metricObservation.findMany({
          where: {
            orgId,
            projectId,
            metric,
            granularity: ROBLOX_GRANULARITY,
            breakdown: '',
            bucketTime: { gte: new Date(`${since}T00:00:00Z`) },
            OR: [{ status: null }, { status: { in: ['Valid', 'Projected'] } }],
          },
          orderBy: { bucketTime: 'asc' },
        });
        const series = rows.map((row) => ({
          day: dayString(row.bucketTime),
          value: RETENTION.has(metric) ? asFraction(row.value) : row.value,
        }));
        // Projected days are Roblox's estimate and change later: never score them.
        const targets = rows
          .filter((row) => row.status !== 'Projected')
          .map((row) => dayString(row.bucketTime))
          .slice(-SCORED_DAYS);
        for (const day of targets) {
          const detection = detectDay(series, day);
          if (detection) found.push({ source: 'roblox', metric, detection });
        }
      }

      for (const metric of ROBLOX_DECLINE) {
        const detection = await this.decline(tx, orgId, projectId, metric, since);
        if (detection) found.push({ source: 'roblox', metric, detection });
      }

      const settings = await tx.analyticsSettings.findFirst({
        where: { orgId, projectId },
        select: { firstEventAt: true },
      });
      if (settings?.firstEventAt) {
        const sdk = await this.sdkDaily(tx, orgId, projectId, since, today, settings.firstEventAt);
        const targets = Array.from({ length: SCORED_DAYS }, (_, i) => addDays(today, -1 - i));
        for (const metric of SDK_WATCHED) {
          for (const day of targets) {
            const detection = detectDay(sdk[metric], day);
            if (detection) found.push({ source: 'sdk', metric, detection });
          }
        }
      }

      for (const { source, metric, detection } of found) {
        const day = new Date(`${detection.day}T00:00:00Z`);
        const data = {
          value: detection.value,
          expected: detection.expected,
          score: detection.score,
          direction: detection.direction,
        };
        await tx.analyticsAnomaly.upsert({
          where: { projectId_source_metric_day: { projectId, source, metric, day } },
          create: { id: uuidv7(), orgId, projectId, source, metric, day, ...data },
          update: data,
        });
      }
      return found.length;
    });
  }

  /**
   * Experiences worth scanning: SDK data or Roblox metrics read in the last few days. Calls
   * `enqueue` for each and returns how many were queued.
   */
  async detectDue(enqueue: (orgId: string, projectId: string) => Promise<void>): Promise<number> {
    const recent = new Date(this.clock().getTime() - 3 * DAY_MS);
    let queued = 0;
    let cursor: string | undefined;
    for (;;) {
      const orgs = await this.db.organization.findMany({
        where: { deletedAt: null },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 500,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      for (const org of orgs) {
        const due = await withTenant(this.db, org.id, async (tx) => {
          const sdk = await tx.analyticsSettings.findMany({
            where: { orgId: org.id, firstEventAt: { not: null } },
            select: { projectId: true },
          });
          const roblox = await tx.metricObservation.findMany({
            where: { orgId: org.id, granularity: ROBLOX_GRANULARITY, fetchedAt: { gt: recent } },
            select: { projectId: true },
            distinct: ['projectId'],
          });
          const ids = [...new Set([...sdk, ...roblox].map((r) => r.projectId))];
          if (ids.length === 0) return [];
          const live = await tx.project.findMany({
            where: { orgId: org.id, id: { in: ids }, deletedAt: null },
            select: { id: true },
          });
          return live.map((p) => p.id);
        });
        for (const projectId of due) {
          await enqueue(org.id, projectId);
          queued++;
        }
      }
      if (orgs.length < 500) return queued;
      cursor = orgs.at(-1)?.id;
    }
  }

  /**
   * A week-over-week decline ending on the latest final (not Projected) day. While a decline
   * from the last week is already recorded, in any status, no new one is made: the member gets
   * one alert per decline, and an acknowledged one is not raised again the next morning.
   */
  private async decline(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    metric: string,
    since: string,
  ): Promise<Detection | null> {
    const rows = await tx.metricObservation.findMany({
      where: {
        orgId,
        projectId,
        metric,
        granularity: ROBLOX_GRANULARITY,
        breakdown: '',
        bucketTime: { gte: new Date(`${since}T00:00:00Z`) },
        OR: [{ status: null }, { status: 'Valid' }],
      },
      orderBy: { bucketTime: 'asc' },
    });
    const series = rows.map((row) => ({ day: dayString(row.bucketTime), value: row.value }));
    const last = series.at(-1);
    if (!last) return null;
    const detection = detectDecline(series, last.day);
    if (!detection) return null;
    const recent = await tx.analyticsAnomaly.findFirst({
      where: {
        orgId,
        projectId,
        source: 'roblox',
        metric,
        day: {
          gte: new Date(`${addDays(last.day, -(DEFAULT_DECLINE.windowDays - 1))}T00:00:00Z`),
          lt: new Date(`${last.day}T00:00:00Z`),
        },
      },
      select: { id: true },
    });
    return recent ? null : detection;
  }

  /** Daily SDK totals from the first event day on; days without activity count as zero. */
  private async sdkDaily(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    since: string,
    today: string,
    firstEventAt: Date,
  ): Promise<Record<(typeof SDK_WATCHED)[number], DailyPoint[]>> {
    const days = await tx.$queryRaw<{ day: string; users: number; robux: number }[]>(Prisma.sql`
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day, count(*)::int AS users,
        coalesce(sum(d.robux_spent), 0)::float8 AS robux
      FROM analytics_player_days d
      WHERE d.org_id = ${orgId}::uuid AND d.project_id = ${projectId}::uuid
        AND d.day >= ${since}::date AND d.day < ${today}::date
      GROUP BY d.day`);
    const errors = await tx.$queryRaw<{ day: string; n: number }[]>(Prisma.sql`
      SELECT to_char((e.occurred_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day, count(*)::int AS n
      FROM analytics_events e
      WHERE e.org_id = ${orgId}::uuid AND e.project_id = ${projectId}::uuid
        AND e.environment = 'LIVE'::"AnalyticsEnvironment" AND e.category = 'error'
        AND e.occurred_at >= ${`${since}T00:00:00Z`}::timestamptz
        AND e.occurred_at < ${`${today}T00:00:00Z`}::timestamptz
      GROUP BY 1`);
    const byDay = new Map(days.map((d) => [d.day, d]));
    const errorsByDay = new Map(errors.map((e) => [e.day, e.n]));
    const first = dayString(firstEventAt) > since ? dayString(firstEventAt) : since;
    const out: Record<(typeof SDK_WATCHED)[number], DailyPoint[]> = {
      'sdk.active_users': [],
      'sdk.revenue_robux': [],
      'sdk.errors': [],
    };
    for (let day = first; day < today; day = addDays(day, 1)) {
      const row = byDay.get(day);
      out['sdk.active_users'].push({ day, value: row?.users ?? 0 });
      out['sdk.revenue_robux'].push({ day, value: row?.robux ?? 0 });
      out['sdk.errors'].push({ day, value: errorsByDay.get(day) ?? 0 });
    }
    return out;
  }
}
