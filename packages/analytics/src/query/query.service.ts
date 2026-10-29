import { assertHistory, policyFor } from '@luaflow/billing';
import {
  AppError,
  type AnalyticsQuery,
  type DistributionQuery,
  type DistributionResultDto,
  type FunnelQuery,
  type FunnelResultDto,
  type MetricDefinitionDto,
  type ProductsResultDto,
  type QueryResultDto,
  type RealtimeDto,
  type RetentionQuery,
  type RetentionResultDto,
  type RobloxMetricId,
  type SdkMetricId,
  type SeriesDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { METRIC_DEFINITIONS, metricDefinition } from '../metrics.js';
import { computeDistribution } from './distribution.js';
import { computeFunnel } from './funnel.js';
import { computeProducts } from './products.js';
import { computeRealtime } from './realtime.js';
import { computeRetention } from './retention.js';
import { robloxSeries } from './roblox-series.js';
import { assembleSeries } from './sdk-math.js';
import { scanEvents } from './sdk-series.js';
import { assertRange, bucketStarts, dayString, instantRange, previousPeriod } from './time.js';
import {
  assertProject,
  segmentMembers,
  type AnalyticsAuthorizer,
  type AnalyticsSegmentFilter,
} from './types.js';

export interface AnalyticsQueryServiceOptions {
  /** Provided by the segments feature; without it, queries naming a segment are refused. */
  segments?: AnalyticsSegmentFilter | null;
  clock?: () => Date;
}

/** Aggregations over many events get more time than ordinary requests. */
const QUERY_TIMEOUT_MS = 30_000;
const FIRST_SEEN = new Set<SdkMetricId>(['sdk.new_users', 'sdk.returning_users']);

/**
 * Explore, realtime, funnels, retention, distributions and product performance for one
 * experience. Roblox metrics are read from the metric_observations cache; SDK metrics are
 * computed from shipLua's own events and player rollups. Every query is scoped to the member's
 * org (RLS and explicit org_id) and the experience.
 */
export class AnalyticsQueryService {
  private readonly clock: () => Date;
  private readonly segments: AnalyticsSegmentFilter | null;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: AnalyticsAuthorizer,
    options: AnalyticsQueryServiceOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.segments = options.segments ?? null;
  }

  async metrics(ctx: MembershipContext): Promise<MetricDefinitionDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    return [...METRIC_DEFINITIONS];
  }

  async query(
    ctx: MembershipContext,
    projectId: string,
    q: AnalyticsQuery,
  ): Promise<QueryResultDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const metric = metricDefinition(q.metric);
    const granularity = metric.source === 'roblox' ? 'day' : q.granularity;
    await withTenant(this.db, ctx.org.id, async (tx) => {
      assertHistory(
        q.from,
        (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
        this.clock(),
      );
      if ('compare' in q && q.compare === 'previous_period') {
        const previous = previousPeriod(q.from, q.to);
        assertHistory(
          previous.from,
          (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
          this.clock(),
        );
      }
    });
    assertRange(q.from, q.to, granularity);
    if (metric.needsEvent && !q.event) {
      throw new AppError('validation_failed', 'Pick the event this metric counts.', [
        { path: 'event', message: 'required for this metric' },
      ]);
    }
    return this.tenant(ctx, projectId, (tx, orgId) =>
      metric.source === 'roblox'
        ? this.robloxQuery(tx, orgId, projectId, q, metric)
        : this.sdkQuery(tx, orgId, projectId, q, metric),
    );
  }

  async realtime(
    ctx: MembershipContext,
    projectId: string,
    environment: 'LIVE' | 'TEST',
  ): Promise<RealtimeDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    return this.tenant(ctx, projectId, (tx, orgId) =>
      computeRealtime(tx, orgId, projectId, environment, this.clock()),
    );
  }

  async funnel(
    ctx: MembershipContext,
    projectId: string,
    q: FunnelQuery,
  ): Promise<FunnelResultDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    await withTenant(this.db, ctx.org.id, async (tx) => {
      assertHistory(
        q.from,
        (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
        this.clock(),
      );
      if ('compare' in q && q.compare === 'previous_period') {
        const previous = previousPeriod(q.from, q.to);
        assertHistory(
          previous.from,
          (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
          this.clock(),
        );
      }
    });
    assertRange(q.from, q.to);
    return this.tenant(ctx, projectId, async (tx, orgId) => {
      const segment = await segmentMembers(this.segments, tx, orgId, projectId, q.segmentId);
      return computeFunnel(tx, orgId, projectId, q, segment);
    });
  }

  async retention(
    ctx: MembershipContext,
    projectId: string,
    q: RetentionQuery,
  ): Promise<RetentionResultDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    await withTenant(this.db, ctx.org.id, async (tx) => {
      assertHistory(
        q.from,
        (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
        this.clock(),
      );
      if ('compare' in q && q.compare === 'previous_period') {
        const previous = previousPeriod(q.from, q.to);
        assertHistory(
          previous.from,
          (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
          this.clock(),
        );
      }
    });
    assertRange(q.from, q.to);
    return this.tenant(ctx, projectId, async (tx, orgId) => {
      const segment = await segmentMembers(this.segments, tx, orgId, projectId, q.segmentId);
      return computeRetention(tx, orgId, projectId, q, segment, dayString(this.clock()));
    });
  }

  async distribution(
    ctx: MembershipContext,
    projectId: string,
    q: DistributionQuery,
  ): Promise<DistributionResultDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    await withTenant(this.db, ctx.org.id, async (tx) => {
      assertHistory(
        q.from,
        (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
        this.clock(),
      );
      if ('compare' in q && q.compare === 'previous_period') {
        const previous = previousPeriod(q.from, q.to);
        assertHistory(
          previous.from,
          (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
          this.clock(),
        );
      }
    });
    assertRange(q.from, q.to);
    return this.tenant(ctx, projectId, async (tx, orgId) => {
      const segment = await segmentMembers(this.segments, tx, orgId, projectId, q.segmentId);
      return computeDistribution(tx, orgId, projectId, q, segment);
    });
  }

  async products(
    ctx: MembershipContext,
    projectId: string,
    q: { from: string; to: string },
  ): Promise<ProductsResultDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    await withTenant(this.db, ctx.org.id, async (tx) => {
      assertHistory(
        q.from,
        (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
        this.clock(),
      );
      if ('compare' in q && q.compare === 'previous_period') {
        const previous = previousPeriod(q.from, q.to);
        assertHistory(
          previous.from,
          (await policyFor(tx, ctx.org.id, this.clock())).historyDays,
          this.clock(),
        );
      }
    });
    assertRange(q.from, q.to);
    return this.tenant(ctx, projectId, (tx, orgId) =>
      computeProducts(tx, orgId, projectId, q.from, q.to),
    );
  }

  private tenant<R>(
    ctx: MembershipContext,
    projectId: string,
    fn: (tx: TransactionClient, orgId: string) => Promise<R>,
  ): Promise<R> {
    const orgId = ctx.org.id;
    return withTenant(
      this.db,
      orgId,
      async (tx) => {
        await assertProject(tx, orgId, projectId);
        return fn(tx, orgId);
      },
      { timeoutMs: QUERY_TIMEOUT_MS },
    );
  }

  private async robloxQuery(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    q: AnalyticsQuery,
    metric: MetricDefinitionDto,
  ): Promise<QueryResultDto> {
    const id = metric.id as RobloxMetricId;
    const notes: string[] = [];
    if (q.granularity === 'hour') notes.push('Roblox metrics are daily; showing days.');
    if (q.split !== 'none') notes.push('Roblox metrics cannot be split here; showing the total.');
    if (q.filters.length > 0) notes.push('Filters apply to shipLua SDK metrics only.');
    if (q.segmentId) notes.push('Segments apply to shipLua SDK metrics only.');
    if (q.environment === 'TEST') notes.push('Roblox metrics count live players only.');
    const current = await robloxSeries(tx, orgId, projectId, id, metric.label, q.from, q.to);
    let compare: SeriesDto[] | null = null;
    if (q.compare === 'previous_period') {
      const prev = previousPeriod(q.from, q.to);
      compare = [
        (await robloxSeries(tx, orgId, projectId, id, metric.label, prev.from, prev.to)).series,
      ];
    }
    return {
      metric,
      series: [current.series],
      compare,
      meta: {
        source: 'roblox',
        freshAt: current.freshAt,
        tentative: current.tentative,
        isDemo: current.isDemo,
        emptyReason: current.emptyReason,
        notes,
      },
    };
  }

  private async sdkQuery(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    q: AnalyticsQuery,
    metric: MetricDefinitionDto,
  ): Promise<QueryResultDto> {
    const id = metric.id as SdkMetricId;
    const segment = await segmentMembers(this.segments, tx, orgId, projectId, q.segmentId);
    const settings = await tx.analyticsSettings.findFirst({
      where: { orgId, projectId },
      select: { firstEventAt: true, lastEventAt: true, lastTestEventAt: true },
    });
    const lastEvent = q.environment === 'LIVE' ? settings?.lastEventAt : settings?.lastTestEventAt;
    const run = async (from: string, to: string): Promise<SeriesDto[]> => {
      const { start, end } = instantRange(from, to);
      const scan = await scanEvents(tx, {
        orgId,
        projectId,
        environment: q.environment,
        start,
        end,
        granularity: q.granularity,
        split: q.split,
        splitLimit: q.splitLimit,
        filters: q.filters,
        event: q.event,
        firstSeen: FIRST_SEEN.has(id),
        segment,
        label: metric.label,
      });
      return assembleSeries(id, scan.rows, scan.keys, bucketStarts(start, end, q.granularity));
    };
    const series = await run(q.from, q.to);
    let compare: SeriesDto[] | null = null;
    if (q.compare === 'previous_period') {
      const prev = previousPeriod(q.from, q.to);
      compare = await run(prev.from, prev.to);
    }
    const hasData = series.some((s) => s.points.some((p) => p.value !== null && p.value !== 0));
    const emptyReason = !settings?.firstEventAt ? 'no_sdk' : hasData ? null : 'no_events';
    const notes: string[] = [];
    if (q.split !== 'none') {
      notes.push(
        'Split values come from each event, so a player seen under two values counts in both.',
      );
    }
    return {
      metric,
      series,
      compare,
      meta: {
        source: 'sdk',
        freshAt: lastEvent?.toISOString() ?? null,
        // The bucket holding "now" is still filling up.
        tentative: instantRange(q.from, q.to).end.getTime() > this.clock().getTime(),
        isDemo: false,
        emptyReason,
        notes,
      },
    };
  }
}
