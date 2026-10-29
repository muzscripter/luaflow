import { automationEnabled } from '@luaflow/billing';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type AdReadinessDto,
  type InsightBenchmarkDto,
  type InsightMetricDto,
  type InsightMetricId,
  type InsightFeedbackRequest,
  type InsightSignalDto,
  type InsightsOverviewDto,
  type MetricPointDto,
  type ReleaseImpactDto,
  type AnalyticsAccessRowDto,
  type AiSuggestionDto,
} from '@luaflow/contracts';
import { RobloxApiError, type MetricSeries, type RobloxPort } from '@luaflow/connections';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { gameWhere, optionalGameWhere, projectWhere, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { adviseFromMix, buildMix } from './acquisition.js';
import { analyticsAccess } from './access.js';
import { buildSuggestions, type SuggestionFacts } from './suggestions.js';
import {
  analyticsAvailability,
  HealthUnavailableError,
  type HealthAuthorizer,
  type HealthCredentials,
} from './health.service.js';
import {
  BENCHMARKED,
  METRIC_CATALOG,
  SERIES_DAYS,
  asFraction,
  compareAroundRelease,
  formatValue,
  metricInfo,
  metricRef,
  summarize,
  type MetricInfo,
} from './insights.js';

export interface InsightsScheduler {
  scheduleRefresh(orgId: string, projectId: string, requestedById: string | null): Promise<void>;
  /** True while a refresh for the experience is queued or running. */
  isRefreshing(orgId: string, projectId: string): Promise<boolean>;
}

export interface InsightsServiceOptions {
  roblox: RobloxPort | null;
  credentials: HealthCredentials | null;
  scheduler: InsightsScheduler;
  clock?: () => Date;
}

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** Benchmarks change slowly and the API is experimental: read them once a day at most. */
const BENCHMARK_HOURS = 24;
/** A member's refresh request within this window of the last read reuses it. */
const MIN_REFRESH_GAP_MS = 10 * 60_000;
const RELEASE_WINDOW_DAYS = 7;
/** Signals look at releases shipped this recently. */
const SIGNAL_LOOKBACK_DAYS = 14;
const BENCHMARK_GRANULARITY = 'Benchmark';
/**
 * New players per acquisition source over the window, stored as one row per source. Its fetch is
 * recorded as a 'series' under its own granularity; the metric is not in the catalog, so it never
 * shows up as a chart.
 */
const ACQUISITION_METRIC = 'UniqueUsersWithPlaySessions';
const ACQUISITION_GRANULARITY = 'Acquisition';
const ACQUISITION_DAYS = 28;

/**
 * Below this many daily players a retention value is a handful of people, not a rate, so ad
 * readiness shows it without comparing it to anything.
 */
const SMALL_GAME_DAU = 50;

const day = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Roblox analytics for one experience, cached in shipLua so pages and AI answers never ask
 * Roblox directly. A worker reads Roblox (on request, or in the daily sweep); everything else
 * reads the stored observations, each with Roblox's own status and the time it was fetched.
 */
export class InsightsService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: HealthAuthorizer,
    private readonly options: InsightsServiceOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async overview(ctx: MembershipContext, projectId: string): Promise<InsightsOverviewDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    return this.read(ctx.org.id, projectId);
  }

  /** Per experience: can analytics be read, and if not, who has to do what. */
  access(ctx: MembershipContext): Promise<AnalyticsAccessRowDto[]> {
    return analyticsAccess(this.db, this.authorizer, ctx);
  }

  /** Asks the worker to read Roblox again, unless it did so a few minutes ago. */
  async requestRefresh(
    ctx: MembershipContext,
    projectId: string,
    request: RequestMeta,
  ): Promise<InsightsOverviewDto> {
    await this.authorizer.assertAllowed(ctx, 'health.refresh', {}, request);
    const orgId = ctx.org.id;
    const { availability, lastFetch } = await withTenant(this.db, orgId, async (tx) => {
      const { availability } = await analyticsAvailability(tx, orgId, projectId);
      const lastFetch = await tx.metricFetch.findFirst({
        where: { orgId, projectId, kind: 'series' },
        orderBy: { fetchedAt: 'desc' },
      });
      return { availability, lastFetch };
    });
    if (availability.state !== 'ready') {
      throw new AppError('conflict', availability.detail);
    }
    const recent =
      lastFetch && this.clock().getTime() - lastFetch.fetchedAt.getTime() < MIN_REFRESH_GAP_MS;
    if (!recent && !(await this.options.scheduler.isRefreshing(orgId, projectId))) {
      await this.options.scheduler.scheduleRefresh(orgId, projectId, ctx.membership.userId);
    }
    return this.read(orgId, projectId);
  }

  /** Worker entry point: reads every metric that is due, then benchmarks once a day. */
  async refresh(orgId: string, projectId: string, { lastAttempt }: { lastAttempt: boolean }) {
    if (!(await withTenant(this.db, orgId, (tx) => automationEnabled(tx, orgId, 'monitoring'))))
      return;
    const { roblox, credentials } = this.options;
    const now = this.clock();
    const state = await withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null },
      });
      if (!project) return null;
      const { availability, connectionId } = await analyticsAvailability(tx, orgId, projectId);
      const connection = connectionId
        ? await tx.connection.findFirst({ where: { orgId, id: connectionId } })
        : null;
      const fetches = await tx.metricFetch.findMany({ where: { orgId, projectId } });
      return {
        universeId: project.robloxUniverseId?.toString() ?? null,
        availability,
        connectionId,
        connectionIsMock: connection?.isMock ?? false,
        fetches,
      };
    });
    if (!state) return;
    if (!roblox || !credentials || state.availability.state !== 'ready' || !state.connectionId) {
      for (const info of METRIC_CATALOG) {
        await this.recordFetch(orgId, projectId, info.metric, 'OneDay', 'series', {
          outcome: 'UNAVAILABLE',
          errorMessage: roblox
            ? state.availability.detail
            : 'Roblox is not configured on this server.',
          isMock: false,
          start: now,
          end: now,
        });
      }
      return;
    }
    const universeId = state.universeId!;
    const isMock = state.connectionIsMock || roblox.isMock;
    const credential = await credentials.getAccessCredential(orgId, state.connectionId);
    const due = (metric: string, kind: string, hours: number) => {
      const last = state.fetches.find((f) => f.metric === metric && f.kind === kind);
      return (
        !last || last.outcome !== 'OK' || now.getTime() - last.fetchedAt.getTime() >= hours * HOUR
      );
    };
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    for (const info of METRIC_CATALOG) {
      if (!due(info.metric, 'series', info.refreshHours)) continue;
      // One day inside the retention limit: Roblox counts it back from now, so a start at midnight
      // exactly retentionDays ago is already out of range and the whole read fails (400).
      const start = new Date(end.getTime() - Math.min(SERIES_DAYS, info.retentionDays - 1) * DAY);
      try {
        const series = await credential.use((c) =>
          roblox.queryMetric(c, universeId, {
            metric: info.metric,
            granularity: 'OneDay',
            startTime: start,
            endTime: end,
          }),
        );
        const stored = await this.storeSeries(orgId, projectId, info.metric, series, isMock);
        await this.recordFetch(orgId, projectId, info.metric, 'OneDay', 'series', {
          outcome: stored > 0 ? 'OK' : 'EMPTY',
          errorMessage: null,
          isMock,
          start,
          end,
        });
      } catch (error) {
        await this.handleError(error, orgId, projectId, info.metric, 'series', start, end, {
          lastAttempt,
          isMock,
        });
      }
    }
    for (const metric of BENCHMARKED) {
      if (!due(metric, 'benchmark', BENCHMARK_HOURS)) continue;
      const start = new Date(end.getTime() - 28 * DAY);
      try {
        const result = await credential.use((c) =>
          roblox.queryBenchmark(c, universeId, {
            metric,
            startTime: start,
            endTime: new Date(end.getTime() - DAY),
            benchmarkType: 'BENCHMARK_TYPE_SIMILARITY',
          }),
        );
        const rows = result.series
          .map((s) => ({ percentile: s.percentile, value: s.points.at(-1)?.value }))
          .filter((r): r is { percentile: string; value: number } => typeof r.value === 'number');
        await withTenant(this.db, orgId, async (tx) => {
          await tx.metricObservation.deleteMany({
            where: { orgId, projectId, metric, granularity: BENCHMARK_GRANULARITY },
          });
          for (const row of rows.slice(0, 5)) {
            await tx.metricObservation.create({
              data: {
                id: uuidv7(),
                orgId,
                projectId,
                metric,
                granularity: BENCHMARK_GRANULARITY,
                breakdown: `Percentile=${row.percentile}`,
                bucketTime: end,
                value: row.value,
                isMock,
                fetchedAt: this.clock(),
              },
            });
          }
        });
        await this.recordFetch(orgId, projectId, metric, BENCHMARK_GRANULARITY, 'benchmark', {
          outcome: rows.length > 0 ? 'OK' : 'EMPTY',
          errorMessage: null,
          isMock,
          start,
          end,
        });
      } catch (error) {
        // Benchmarks are experimental and optional: a failure never fails the refresh.
        if (error instanceof AppError) throw error;
        await this.recordFetch(orgId, projectId, metric, BENCHMARK_GRANULARITY, 'benchmark', {
          outcome: 'ERROR',
          errorMessage:
            error instanceof RobloxApiError ? error.message : 'Benchmarks could not be read.',
          isMock,
          start,
          end,
        });
      }
    }
    if (due(ACQUISITION_METRIC, 'series', BENCHMARK_HOURS)) {
      const start = new Date(end.getTime() - ACQUISITION_DAYS * DAY);
      try {
        const series = await credential.use((c) =>
          roblox.queryMetric(c, universeId, {
            metric: ACQUISITION_METRIC,
            granularity: 'None',
            startTime: start,
            endTime: end,
            breakdown: ['AcquisitionSource'],
          }),
        );
        const rows = series
          .map((s) => ({
            source: s.breakdowns.find((b) => b.dimension === 'AcquisitionSource')?.value ?? '',
            players: s.points.reduce((sum, p) => sum + p.value, 0),
          }))
          .filter((row) => row.source !== '');
        await withTenant(this.db, orgId, async (tx) => {
          await tx.metricObservation.deleteMany({
            where: {
              orgId,
              projectId,
              metric: ACQUISITION_METRIC,
              granularity: ACQUISITION_GRANULARITY,
            },
          });
          for (const row of rows.slice(0, 40)) {
            await tx.metricObservation.create({
              data: {
                id: uuidv7(),
                orgId,
                projectId,
                metric: ACQUISITION_METRIC,
                granularity: ACQUISITION_GRANULARITY,
                breakdown: `AcquisitionSource=${row.source}`.slice(0, 300),
                bucketTime: end,
                value: row.players,
                isMock,
                fetchedAt: this.clock(),
              },
            });
          }
        });
        await this.recordFetch(
          orgId,
          projectId,
          ACQUISITION_METRIC,
          ACQUISITION_GRANULARITY,
          'series',
          {
            outcome: rows.length > 0 ? 'OK' : 'EMPTY',
            errorMessage: null,
            isMock,
            start,
            end,
          },
        );
      } catch (error) {
        // Like benchmarks, the acquisition mix is optional: a failure never fails the refresh.
        if (error instanceof AppError) throw error;
        await this.recordFetch(
          orgId,
          projectId,
          ACQUISITION_METRIC,
          ACQUISITION_GRANULARITY,
          'series',
          {
            outcome: 'ERROR',
            errorMessage:
              error instanceof RobloxApiError
                ? error.message
                : 'Acquisition sources could not be read.',
            isMock,
            start,
            end,
          },
        );
      }
    }
  }

  /** The daily sweep: every experience that can read analytics and has not been read today. */
  async refreshDue(enqueue: (orgId: string, projectId: string) => Promise<void>): Promise<number> {
    const cutoff = new Date(this.clock().getTime() - 20 * HOUR);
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
          if (!(await automationEnabled(tx, org.id, 'monitoring'))) return [];
          const ready = await tx.capabilityStatus.findMany({
            where: { orgId: org.id, capability: 'ANALYTICS_READ', state: 'AVAILABLE' },
            select: { projectId: true },
            distinct: ['projectId'],
            take: 200,
          });
          const fresh = await tx.metricFetch.findMany({
            where: { orgId: org.id, kind: 'series', fetchedAt: { gt: cutoff } },
            select: { projectId: true },
            distinct: ['projectId'],
          });
          const done = new Set(fresh.map((f) => f.projectId));
          return ready.map((r) => r.projectId).filter((id) => !done.has(id));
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

  async releaseImpact(ctx: MembershipContext, releaseId: string): Promise<ReleaseImpactDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const release = await tx.release.findFirst({
        where: { orgId, id: releaseId, ...optionalGameWhere(ctx) },
        include: { project: { select: { id: true, name: true } } },
      });
      if (!release) throw new AppError('not_found', 'Release not found.');
      const base = {
        release: {
          id: release.id,
          name: release.name,
          releasedAt: release.releasedAt?.toISOString() ?? null,
        },
        project: release.project,
        windowDays: RELEASE_WINDOW_DAYS,
      };
      if (!release.releasedAt) {
        return {
          ...base,
          unavailable: 'Mark the release as shipped to compare before and after.',
          isMock: false,
          rows: [],
        };
      }
      if (!release.project) {
        return {
          ...base,
          unavailable: 'Link the release to an experience to compare its numbers.',
          isMock: false,
          rows: [],
        };
      }
      const points = await this.points(tx, orgId, release.project.id);
      if (points.size === 0) {
        return {
          ...base,
          unavailable:
            'No Roblox analytics are stored for this experience yet. Refresh them on the Insights page.',
          isMock: false,
          rows: [],
        };
      }
      const isMock = await this.anyMock(tx, orgId, release.project.id);
      const shipped = day(release.releasedAt);
      return {
        ...base,
        unavailable: null,
        isMock,
        rows: METRIC_CATALOG.map((info) =>
          compareAroundRelease(
            info,
            release.project!.id,
            points.get(info.metric) ?? [],
            shipped,
            RELEASE_WINDOW_DAYS,
            release.name,
          ),
        ),
      };
    });
  }

  /** Metrics that moved the wrong way after a recent release, from stored data only. */
  async signals(ctx: MembershipContext): Promise<InsightSignalDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const since = new Date(this.clock().getTime() - SIGNAL_LOOKBACK_DAYS * DAY);
    return withTenant(this.db, orgId, async (tx) => {
      const releases = await tx.release.findMany({
        where: { orgId, releasedAt: { gte: since }, projectId: { not: null }, ...gameWhere(ctx) },
        include: { project: { select: { id: true, name: true, deletedAt: true } } },
        orderBy: { releasedAt: 'desc' },
        take: 10,
      });
      const out: InsightSignalDto[] = [];
      for (const release of releases) {
        const project = release.project;
        if (!project || project.deletedAt || !release.releasedAt) continue;
        const points = await this.points(tx, orgId, project.id);
        if (points.size === 0) continue;
        const isMock = await this.anyMock(tx, orgId, project.id);
        for (const info of METRIC_CATALOG) {
          const row = compareAroundRelease(
            info,
            project.id,
            points.get(info.metric) ?? [],
            day(release.releasedAt),
            RELEASE_WINDOW_DAYS,
            release.name,
          );
          if (row.verdict !== 'worse') continue;
          const id = `${release.id}:${info.metric}`;
          out.push({
            id,
            level:
              info.group === 'stability' || info.metric === 'ForwardD1Retention'
                ? 'warning'
                : 'info',
            project: { id: project.id, name: project.name },
            release: { id: release.id, name: release.name },
            row,
            isMock,
            helpful: null,
          });
        }
      }
      const shown = out.slice(0, 10);
      const answers = await tx.insightFeedback.findMany({
        where: { orgId, userId: ctx.membership.userId, insightKey: { in: shown.map((s) => s.id) } },
        select: { insightKey: true, helpful: true },
      });
      const byKey = new Map(answers.map((a) => [a.insightKey, a.helpful]));
      return shown.map((s) => ({ ...s, helpful: byKey.get(s.id) ?? null }));
    });
  }

  /** Stores a member's "Was this helpful?" on an insight, so the Brain can learn what lands. */
  async rateInsight(
    ctx: MembershipContext,
    input: InsightFeedbackRequest,
  ): Promise<{ helpful: boolean }> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    return withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: input.projectId, deletedAt: null, ...projectWhere(ctx) },
        select: { id: true },
      });
      if (!project) throw new AppError('not_found', 'Experience not found.');
      const row = await tx.insightFeedback.upsert({
        where: { orgId_insightKey_userId: { orgId, insightKey: input.insightId, userId } },
        create: {
          id: uuidv7(),
          orgId,
          projectId: project.id,
          userId,
          insightKey: input.insightId,
          metric: input.metric,
          helpful: input.helpful,
        },
        update: { helpful: input.helpful, metric: input.metric, projectId: project.id },
        select: { helpful: true },
      });
      return { helpful: row.helpful };
    });
  }

  /**
   * What to do about the ad budget, from where new players come from (Roblox acquisition
   * sources): Home recommendations versus ads. Retention is shown next to it as context. It
   * never estimates spend, installs, CPI or ROAS: Roblox does not expose them to shipLua.
   */
  async adReadiness(ctx: MembershipContext, projectId: string): Promise<AdReadinessDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const overview = await this.read(ctx.org.id, projectId);
    const byId = new Map(overview.metrics.map((m) => [m.metric, m]));
    const benchmarks = new Map(overview.benchmarks.map((b) => [b.metric, b]));
    const dau = byId.get('DailyActiveUsers')?.recent ?? null;
    const small = dau !== null && dau < SMALL_GAME_DAU;
    // Context only, never a gate: the verdict comes from the acquisition mix. Compared only with
    // Roblox's benchmark for similar games, and not at all while the game is too small to measure.
    const check = (metric: InsightMetricId) => {
      const info = metricInfo(metric)!;
      const m = byId.get(metric);
      const enough = (m?.points.length ?? 0) >= 7;
      const value = enough ? (m?.recent ?? null) : null;
      const median = benchmarks.get(metric)?.percentiles.find((p) => p.percentile === '50')?.value;
      const bar = small ? null : (median ?? null);
      const barSource = bar !== null ? ('benchmark' as const) : null;
      const passes =
        value === null || bar === null
          ? null
          : info.better === 'higher'
            ? asFraction(info.unit, value) >= asFraction(info.unit, bar)
            : value <= bar;
      const shown = (v: number) => formatValue(info.unit, v);
      const text =
        value === null
          ? `${info.label}: fewer than 7 days of data.`
          : small
            ? `${info.label}: ${shown(value)} over the last 7 days, from about ${Math.round(dau)} players a day. That is too few players to read as a rate, so it says little yet and is no reason to hold off a small ad test.`
            : bar === null
              ? `${info.label}: ${shown(value)} over the last 7 days.`
              : `${info.label}: ${shown(value)} over the last 7 days, against ${shown(bar)} for similar experiences (Roblox benchmark, experimental).`;
      return {
        ref: metricRef(projectId, metric),
        metric,
        label: info.label,
        target: { type: 'metric' as const, projectId, metric },
        value,
        unit: info.unit,
        bar,
        barSource,
        passes,
        text,
      } satisfies AdReadinessDto['checks'][number];
    };
    const checks = [check('ForwardD1Retention'), check('ForwardD7Retention')];
    const rows = await withTenant(this.db, ctx.org.id, (tx) =>
      tx.metricObservation.findMany({
        where: {
          orgId: ctx.org.id,
          projectId,
          metric: ACQUISITION_METRIC,
          granularity: ACQUISITION_GRANULARITY,
        },
      }),
    );
    const mix =
      rows.length > 0
        ? buildMix(
            rows.map((row) => ({
              source: row.breakdown.replace('AcquisitionSource=', ''),
              players: row.value,
            })),
            ACQUISITION_DAYS,
            rows[0]!.fetchedAt,
          )
        : null;
    const { verdict, headline, advice } = adviseFromMix(mix, overview.project.name);
    return {
      project: overview.project,
      verdict,
      headline,
      mix,
      advice,
      checks,
      limits: [
        'Roblox gives shipLua where players came from, but not your ad spend, so shipLua shows no cost per install or return on ad spend unless you enter a campaign’s spend yourself.',
        'Spend advice is a rule of thumb from the mix, not a forecast: check the mix again after every change.',
        'Retention is shown for context only. It never blocks a small, capped test: on a new game the test is how you get enough players to measure retention at all.',
        'Rewarded video ads shown inside your game earn money; they are not the cost of advertising it. shipLua keeps the two apart.',
        'shipLua never starts, pauses or edits a campaign. Those decisions stay in the Ads Manager.',
      ],
      isMock: overview.isMock || rows.some((row) => row.isMock),
    };
  }

  /**
   * Suggested questions for a new conversation, from fixed checks over stored data. Works
   * without analytics too: the season check needs only the plan calendar.
   */
  async suggestions(
    ctx: MembershipContext,
    query: { projectId?: string | undefined; today?: string | undefined },
  ): Promise<AiSuggestionDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const today = query.today ?? day(this.clock());
    const horizon = new Date(Date.parse(`${today}T00:00:00Z`) + 40 * DAY);
    const facts = await withTenant(this.db, orgId, async (tx) => {
      const projects = await tx.project.findMany({
        where: { orgId, deletedAt: null, status: 'ACTIVE', ...projectWhere(ctx) },
        select: { id: true, name: true, robloxUniverseId: true },
        orderBy: { createdAt: 'asc' },
        take: 200,
      });
      const project =
        projects.find((p) => p.id === query.projectId) ??
        projects.find((p) => p.robloxUniverseId !== null) ??
        projects[0] ??
        null;
      const scope = project ? { OR: [{ projectId: project.id }, { projectId: null }] } : {};
      const events = await tx.liveOpsEvent.findMany({
        where: {
          orgId,
          status: 'PLANNED',
          endsAt: { gte: new Date(`${today}T00:00:00Z`) },
          startsAt: { lte: horizon },
          ...scope,
        },
        select: { name: true, startsAt: true, endsAt: true },
        take: 100,
      });
      const releases = await tx.release.findMany({
        where: { orgId, status: { in: ['PLANNED', 'IN_PROGRESS'] }, ...scope },
        select: { name: true, targetDate: true },
        take: 100,
      });
      const runningCampaigns = project
        ? await tx.campaignPlan.count({
            where: { orgId, projectId: project.id, status: 'RUNNING' },
          })
        : 0;
      return {
        project: project ? { id: project.id, name: project.name } : null,
        hasUniverse: (project?.robloxUniverseId ?? null) !== null,
        plans: [
          ...events.map((e) => ({ name: e.name, from: day(e.startsAt), to: day(e.endsAt) })),
          ...releases.map((r) => {
            const target = r.targetDate ? day(r.targetDate) : null;
            return { name: r.name, from: target, to: target };
          }),
        ],
        runningCampaigns,
      };
    });
    const signals = await this.signals(ctx);
    let crash: SuggestionFacts['crash'] = null;
    let players: SuggestionFacts['players'] = null;
    let adVerdict: SuggestionFacts['adVerdict'] = null;
    if (facts.project && facts.hasUniverse) {
      const overview = await this.read(orgId, facts.project.id);
      const pick = (metric: InsightMetricId) => {
        const found = overview.metrics.find((m) => m.metric === metric && m.points.length > 0);
        return found ? { trend: found.trend, change: found.change } : null;
      };
      crash = pick('ClientCrashRate15m');
      players = pick('DailyActiveUsers');
      if (facts.runningCampaigns > 0) {
        adVerdict = (await this.adReadiness(ctx, facts.project.id)).verdict;
      }
    }
    return buildSuggestions({
      today,
      project: facts.project,
      plans: facts.plans,
      signals: signals.map((signal) => ({
        id: signal.id,
        metricLabel: signal.row.label,
        statement: signal.row.statement,
        projectId: signal.project.id,
        releaseId: signal.release.id,
        releaseName: signal.release.name,
      })),
      crash,
      players,
      adVerdict,
      runningCampaigns: facts.runningCampaigns,
    });
  }

  // ───────────── internals ─────────────

  private async read(orgId: string, projectId: string): Promise<InsightsOverviewDto> {
    const data = await withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null },
        select: { id: true, name: true },
      });
      if (!project) throw new AppError('not_found', 'Experience not found.');
      const { availability } = await analyticsAvailability(tx, orgId, projectId);
      const points = await this.points(tx, orgId, projectId);
      const fetches = await tx.metricFetch.findMany({ where: { orgId, projectId } });
      const benchmarkRows = await tx.metricObservation.findMany({
        where: { orgId, projectId, granularity: BENCHMARK_GRANULARITY },
        orderBy: { breakdown: 'asc' },
      });
      const isMock = await this.anyMock(tx, orgId, projectId);
      return { project, availability, points, fetches, benchmarkRows, isMock };
    });
    const refreshing = await this.options.scheduler.isRefreshing(orgId, projectId);
    let staleAfter: number | null = null;
    const metrics: InsightMetricDto[] = METRIC_CATALOG.map((info) => {
      const points = data.points.get(info.metric) ?? [];
      const fetch = data.fetches.find((f) => f.metric === info.metric && f.kind === 'series');
      if (fetch) {
        const next = fetch.fetchedAt.getTime() + info.refreshHours * HOUR;
        staleAfter = staleAfter === null ? next : Math.min(staleAfter, next);
      }
      return {
        ref: metricRef(projectId, info.metric),
        metric: info.metric,
        label: info.label,
        description: info.description,
        unit: info.unit,
        better: info.better,
        group: info.group,
        target: { type: 'metric', projectId, metric: info.metric },
        points,
        ...summarize(info, points),
        fetch: fetch
          ? {
              outcome: fetch.outcome as 'OK' | 'EMPTY' | 'UNAVAILABLE' | 'ERROR',
              fetchedAt: fetch.fetchedAt.toISOString(),
              errorMessage: fetch.errorMessage,
            }
          : null,
      };
    });
    const benchmarks: InsightBenchmarkDto[] = [];
    for (const metric of BENCHMARKED) {
      const rows = data.benchmarkRows.filter((r) => r.metric === metric);
      if (rows.length === 0) continue;
      benchmarks.push({
        metric,
        label: metricInfo(metric)!.label,
        percentiles: rows.map((r) => ({
          percentile: r.breakdown.replace('Percentile=', ''),
          value: r.value,
        })),
        fetchedAt: rows[0]!.fetchedAt.toISOString(),
      });
    }
    return {
      project: data.project,
      availability: data.availability,
      isMock: data.isMock,
      refreshing,
      staleAfter: staleAfter === null ? null : new Date(staleAfter).toISOString(),
      metrics,
      benchmarks,
    };
  }

  /** Stored daily points per metric, oldest first, whole-experience totals only. */
  private async points(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
  ): Promise<Map<string, MetricPointDto[]>> {
    const since = new Date(this.clock().getTime() - (SERIES_DAYS + 5) * DAY);
    const rows = await tx.metricObservation.findMany({
      where: { orgId, projectId, granularity: 'OneDay', breakdown: '', bucketTime: { gte: since } },
      orderBy: { bucketTime: 'asc' },
      take: 2000,
    });
    const map = new Map<string, MetricPointDto[]>();
    for (const row of rows) {
      const list = map.get(row.metric) ?? [];
      list.push({
        date: day(row.bucketTime),
        value: row.value,
        status: (row.status as MetricPointDto['status']) ?? null,
      });
      map.set(row.metric, list);
    }
    return map;
  }

  private async anyMock(tx: TransactionClient, orgId: string, projectId: string) {
    return (await tx.metricFetch.count({ where: { orgId, projectId, isMock: true } })) > 0;
  }

  private async storeSeries(
    orgId: string,
    projectId: string,
    metric: string,
    series: MetricSeries[],
    isMock: boolean,
  ): Promise<number> {
    const total = series.find((s) => s.breakdowns.length === 0) ?? series[0];
    const points = (total?.points ?? []).filter((p) => !Number.isNaN(Date.parse(p.time)));
    const fetchedAt = this.clock();
    await withTenant(this.db, orgId, async (tx) => {
      for (const point of points.slice(0, 400)) {
        const bucketTime = new Date(Date.parse(point.time));
        const data = { value: point.value, status: point.status ?? null, isMock, fetchedAt };
        await tx.metricObservation.upsert({
          where: {
            orgId_projectId_metric_granularity_breakdown_bucketTime: {
              orgId,
              projectId,
              metric,
              granularity: 'OneDay',
              breakdown: '',
              bucketTime,
            },
          },
          create: {
            id: uuidv7(),
            orgId,
            projectId,
            metric,
            granularity: 'OneDay',
            breakdown: '',
            bucketTime,
            ...data,
          },
          update: data,
        });
      }
    });
    return points.length;
  }

  private async recordFetch(
    orgId: string,
    projectId: string,
    metric: string,
    granularity: string,
    kind: 'series' | 'benchmark',
    outcome: {
      outcome: 'OK' | 'EMPTY' | 'UNAVAILABLE' | 'ERROR';
      errorMessage: string | null;
      isMock: boolean;
      start: Date;
      end: Date;
    },
  ) {
    const data = {
      outcome: outcome.outcome,
      errorMessage: outcome.errorMessage?.slice(0, 500) ?? null,
      isMock: outcome.isMock,
      rangeStart: outcome.start,
      rangeEnd: outcome.end,
      fetchedAt: this.clock(),
    };
    await withTenant(this.db, orgId, (tx) =>
      tx.metricFetch.upsert({
        where: {
          orgId_projectId_metric_granularity_kind: { orgId, projectId, metric, granularity, kind },
        },
        create: { id: uuidv7(), orgId, projectId, metric, granularity, kind, ...data },
        update: data,
      }),
    );
  }

  private async handleError(
    error: unknown,
    orgId: string,
    projectId: string,
    metric: string,
    kind: 'series',
    start: Date,
    end: Date,
    { lastAttempt, isMock }: { lastAttempt: boolean; isMock: boolean },
  ) {
    if (error instanceof RobloxApiError && (error.status === 429 || error.status >= 500)) {
      // Roblox is busy or over the data-point budget: let the job runner back off and retry.
      if (!lastAttempt) throw new HealthUnavailableError(error.message, { cause: error });
    }
    const message =
      error instanceof RobloxApiError
        ? error.status === 401 || error.status === 403
          ? 'Roblox refused the request. Reconnect Roblox with the universe.analytics:read permission for this experience.'
          : error.message
        : error instanceof AppError
          ? error.message
          : 'Roblox analytics could not be read.';
    await this.recordFetch(orgId, projectId, metric, 'OneDay', kind, {
      outcome: 'ERROR',
      errorMessage: message,
      isMock,
      start,
      end,
    });
    if (!(error instanceof RobloxApiError) && !(error instanceof AppError)) throw error;
  }
}

export type { MetricInfo };
