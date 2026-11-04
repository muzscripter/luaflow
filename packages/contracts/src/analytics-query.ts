import { z } from 'zod';
import { IdSchema } from './common.js';
import {
  AnalyticsEnvironmentSchema,
  EventCategorySchema,
  EventNameSchema,
} from './analytics-ingest.js';

// ───────────── Metric catalog with provenance ─────────────
// Every number on an analytics page names where it came from. "roblox" metrics are read from the
// Analytics Query API into metric_observations (historical, UTC days, can be Projected); "sdk"
// metrics are computed by shipLua from its own SDK events (near real time).

export const MetricSourceSchema = z.enum(['roblox', 'sdk']);
export type MetricSource = z.infer<typeof MetricSourceSchema>;

export const MetricUnitSchema = z.enum([
  'count',
  'share',
  'percent',
  'seconds',
  'minutes',
  'robux',
]);
export type MetricUnit = z.infer<typeof MetricUnitSchema>;

export const SDK_METRICS = [
  'sdk.active_users',
  'sdk.new_users',
  'sdk.returning_users',
  'sdk.sessions',
  'sdk.avg_session_seconds',
  'sdk.playtime_per_user_seconds',
  'sdk.revenue_robux',
  'sdk.paying_users',
  'sdk.payer_conversion',
  'sdk.arpdau_robux',
  'sdk.arppu_robux',
  'sdk.event_count',
  'sdk.event_users',
  'sdk.event_value_sum',
  'sdk.errors',
] as const;
export const SdkMetricIdSchema = z.enum(SDK_METRICS);
export type SdkMetricId = z.infer<typeof SdkMetricIdSchema>;

/** Roblox Analytics Query API metrics shipLua caches, by their documented names. */
export const ROBLOX_METRICS = [
  'DailyActiveUsers',
  'MonthlyActiveUsers',
  'DauMauStickiness',
  'Visits',
  'AverageSessionLengthMinutes',
  'AveragePlayTimeMinutesPerDAU',
  'ForwardD1Retention',
  'ForwardD7Retention',
  'ForwardD30Retention',
  'DailyRevenue',
  'PayingUsers',
  'PayingUsersCVR',
  'AverageRevenuePerPayingUser',
  'AverageRevenuePerUser',
  'ImpressionCVR',
  'QualifiedEndToEndCVR',
  'ClientCrashRate15m',
  'PeakConcurrentPlayers',
] as const;
export const RobloxMetricIdSchema = z.enum(ROBLOX_METRICS);
export type RobloxMetricId = z.infer<typeof RobloxMetricIdSchema>;

export const MetricIdSchema = z.union([SdkMetricIdSchema, RobloxMetricIdSchema]);
export type MetricId = z.infer<typeof MetricIdSchema>;

export const MetricDefinitionSchema = z.object({
  id: MetricIdSchema,
  label: z.string(),
  source: MetricSourceSchema,
  unit: MetricUnitSchema,
  better: z.enum(['higher', 'lower', 'neutral']),
  group: z.enum(['engagement', 'retention', 'monetization', 'acquisition', 'health', 'events']),
  /** The exact definition shown next to the number. */
  definition: z.string(),
  /** Needs an event name (sdk.event_*). */
  needsEvent: z.boolean(),
  /** Dimensions it can be split by. */
  splits: z.array(z.string()),
});
export type MetricDefinitionDto = z.infer<typeof MetricDefinitionSchema>;

// ───────────── Explore / dashboard queries ─────────────

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const SPLIT_DIMENSIONS = ['none', 'platform', 'country', 'build', 'place_version'] as const;
export const SplitDimensionSchema = z.enum(SPLIT_DIMENSIONS);

export const QueryFilterSchema = z
  .object({
    dimension: z.enum(['platform', 'country', 'build', 'place_version']),
    op: z.enum(['in', 'not_in']),
    values: z.array(z.string().min(1).max(40)).min(1).max(20),
  })
  .strict();

export const AnalyticsQuerySchema = z
  .object({
    metric: MetricIdSchema,
    /** For sdk.event_*: which event (category + name prefix). */
    event: z
      .object({ category: EventCategorySchema, name: z.string().max(160).optional() })
      .strict()
      .optional(),
    from: Day,
    /** Inclusive. */
    to: Day,
    granularity: z.enum(['hour', 'day']).default('day'),
    split: SplitDimensionSchema.default('none'),
    /** Top N split values; the rest are summed into "Other". */
    splitLimit: z.number().int().min(1).max(10).default(5),
    filters: z.array(QueryFilterSchema).max(5).default([]),
    segmentId: IdSchema.optional(),
    compare: z.enum(['none', 'previous_period']).default('none'),
    environment: AnalyticsEnvironmentSchema.default('LIVE'),
  })
  .strict()
  .refine((q) => q.from <= q.to, { message: 'from must be on or before to', path: ['from'] });
export type AnalyticsQuery = z.infer<typeof AnalyticsQuerySchema>;

export const SeriesPointSchema = z.object({
  /** ISO timestamp of the bucket start (UTC). */
  t: z.iso.datetime(),
  value: z.number().nullable(),
  /** Roblox status for roblox metrics; null for sdk metrics. */
  status: z.enum(['Valid', 'Projected', 'NotStatisticallySignificant']).nullable(),
});

export const SeriesSchema = z.object({
  key: z.string(),
  label: z.string(),
  points: z.array(SeriesPointSchema),
  total: z.number().nullable(),
});
export type SeriesDto = z.infer<typeof SeriesSchema>;

export const QueryResultSchema = z.object({
  metric: MetricDefinitionSchema,
  series: z.array(SeriesSchema),
  /** Same shape, shifted back by one period, when compare = previous_period. */
  compare: z.array(SeriesSchema).nullable(),
  meta: z.object({
    source: MetricSourceSchema,
    /** When the underlying data was last updated (Roblox fetch time or last SDK event). */
    freshAt: z.iso.datetime().nullable(),
    tentative: z.boolean(),
    isDemo: z.boolean(),
    /** Why there is no data, when there is none. */
    emptyReason: z
      .enum(['no_sdk', 'no_events', 'no_roblox_connection', 'not_fetched', 'insufficient_data'])
      .nullable(),
    notes: z.array(z.string()),
  }),
});
export type QueryResultDto = z.infer<typeof QueryResultSchema>;

// ───────────── Realtime ─────────────

export const RealtimeSchema = z.object({
  environment: AnalyticsEnvironmentSchema,
  /** Distinct players with an event in the last 5 minutes. */
  activeNow: z.number().int(),
  last24h: z.object({
    activeUsers: SeriesSchema,
    newUsers: SeriesSchema,
    returningUsers: SeriesSchema,
    revenue: SeriesSchema,
    events: SeriesSchema,
  }),
  topEvents: z.array(
    z.object({ category: EventCategorySchema, name: z.string(), count: z.number().int() }),
  ),
  byPlaceVersion: z.array(
    z.object({ placeVersion: z.number().int().nullable(), users: z.number().int() }),
  ),
  recentErrors: z.array(
    z.object({ name: z.string(), count: z.number().int(), lastAt: z.iso.datetime() }),
  ),
  lastEventAt: z.iso.datetime().nullable(),
  generatedAt: z.iso.datetime(),
});
export type RealtimeDto = z.infer<typeof RealtimeSchema>;

// ───────────── Funnels ─────────────

export const FunnelStepSchema = z
  .object({
    category: EventCategorySchema,
    /** Exact event name, or a prefix ending in ":*". */
    name: z.string().min(1).max(160),
    label: z.string().max(60).optional(),
  })
  .strict();

export const FunnelDefinitionSchema = z
  .object({
    steps: z.array(FunnelStepSchema).min(2).max(10),
    /** A player must finish all steps within this many hours of the first. */
    windowHours: z
      .number()
      .int()
      .min(1)
      .max(24 * 30)
      .default(24),
    /** Steps must happen in this order (otherwise any order counts). */
    ordered: z.boolean().default(true),
  })
  .strict();
export type FunnelDefinition = z.infer<typeof FunnelDefinitionSchema>;

export const FunnelQuerySchema = z
  .object({
    definition: FunnelDefinitionSchema,
    from: Day,
    to: Day,
    /** start_day / start_week group players by when they did step 1 (cohorts). */
    split: z
      .enum(['none', 'platform', 'country', 'build', 'start_day', 'start_week'])
      .default('none'),
    segmentId: IdSchema.optional(),
  })
  .strict();
export type FunnelQuery = z.infer<typeof FunnelQuerySchema>;

export const FunnelResultSchema = z.object({
  groups: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      steps: z.array(
        z.object({
          label: z.string(),
          users: z.number().int(),
          /** Share of step 1 users. */
          conversion: z.number(),
          /** Share of the previous step's users lost here. */
          dropOff: z.number(),
          medianSecondsFromPrevious: z.number().nullable(),
        }),
      ),
    }),
  ),
  meta: z.object({ isDemo: z.boolean(), notes: z.array(z.string()) }),
});
export type FunnelResultDto = z.infer<typeof FunnelResultSchema>;

/**
 * Where a saved funnel stands, from its LIVE events over the last week:
 * created (no step seen), receiving (some events, fewer than the threshold or a step never seen),
 * active (step 1 reached the threshold and every step has been seen).
 */
export const FUNNEL_STATES = ['created', 'receiving', 'active'] as const;
export const FunnelStateSchema = z.enum(FUNNEL_STATES);
export type FunnelState = z.infer<typeof FunnelStateSchema>;
/** Step 1 events in the window that make a funnel active. */
export const FUNNEL_ACTIVE_THRESHOLD = 50;
export const FUNNEL_STATUS_DAYS = 7;

export const FunnelStatusSchema = z.object({
  analysisId: IdSchema,
  state: FunnelStateSchema,
  /** Events per step in the window, counted up to FUNNEL_ACTIVE_THRESHOLD. */
  stepEvents: z.array(z.number().int()),
  lastEventAt: z.iso.datetime().nullable(),
});
export type FunnelStatusDto = z.infer<typeof FunnelStatusSchema>;

/** Pure rule behind FunnelStatusDto.state, shared by the API and tests. */
export function funnelState(stepEvents: readonly number[]): FunnelState {
  if (stepEvents.every((n) => n === 0)) return 'created';
  const first = stepEvents[0] ?? 0;
  return first >= FUNNEL_ACTIVE_THRESHOLD && stepEvents.every((n) => n > 0)
    ? 'active'
    : 'receiving';
}

// ───────────── Retention and cohorts ─────────────

export const RetentionQuerySchema = z
  .object({
    from: Day,
    to: Day,
    /** Days after the cohort day to report, e.g. [1, 3, 7, 14, 30]. */
    days: z.array(z.number().int().min(0).max(90)).min(1).max(15).default([1, 3, 7, 14, 30]),
    /** Return = any session (default) or a specific event. */
    returnEvent: z
      .object({ category: EventCategorySchema, name: z.string().max(160) })
      .strict()
      .optional(),
    /** Rolling ("on or after day N") instead of classic ("exactly on day N"). */
    rolling: z.boolean().default(false),
    metric: z.enum(['retention', 'revenue_per_user', 'playtime_per_user']).default('retention'),
    segmentId: IdSchema.optional(),
  })
  .strict();
export type RetentionQuery = z.infer<typeof RetentionQuerySchema>;

export const RetentionResultSchema = z.object({
  metric: z.enum(['retention', 'revenue_per_user', 'playtime_per_user']),
  days: z.array(z.number().int()),
  cohorts: z.array(
    z.object({
      cohortDay: Day,
      size: z.number().int(),
      /** One value per requested day; null when that day hasn't happened yet. */
      values: z.array(z.number().nullable()),
    }),
  ),
  /** Size-weighted average across cohorts that reached each day. */
  average: z.array(z.number().nullable()),
  /** Roblox's own ForwardD1/D7/D30 retention for the same range, for cross-checking. */
  roblox: z
    .object({ d1: z.number().nullable(), d7: z.number().nullable(), d30: z.number().nullable() })
    .nullable(),
  meta: z.object({ isDemo: z.boolean(), notes: z.array(z.string()) }),
});
export type RetentionResultDto = z.infer<typeof RetentionResultSchema>;

// ───────────── Distributions ─────────────

export const DISTRIBUTION_METRICS = [
  'playtime_seconds',
  'sessions',
  'robux_spent',
  'purchases',
  'level',
] as const;

export const DistributionQuerySchema = z
  .object({
    metric: z.enum(DISTRIBUTION_METRICS),
    /** Lifetime totals per player, or one value per player-day in the range. */
    scope: z.enum(['lifetime', 'per_day']).default('lifetime'),
    from: Day,
    to: Day,
    buckets: z.number().int().min(3).max(40).default(12),
    segmentId: IdSchema.optional(),
  })
  .strict();
export type DistributionQuery = z.infer<typeof DistributionQuerySchema>;

export const DistributionResultSchema = z.object({
  metric: z.enum(DISTRIBUTION_METRICS),
  population: z.number().int(),
  buckets: z.array(
    z.object({ min: z.number(), max: z.number(), count: z.number().int(), share: z.number() }),
  ),
  percentiles: z.object({
    p25: z.number().nullable(),
    p50: z.number().nullable(),
    p75: z.number().nullable(),
    p90: z.number().nullable(),
    p99: z.number().nullable(),
  }),
  mean: z.number().nullable(),
  meta: z.object({ isDemo: z.boolean(), notes: z.array(z.string()) }),
});
export type DistributionResultDto = z.infer<typeof DistributionResultSchema>;

// ───────────── Monetization ─────────────

export const ProductsQuerySchema = z.object({ from: Day, to: Day }).strict();

export const ProductPerformanceSchema = z.object({
  /** Event name of the purchase, e.g. "GamePass:12345" or "DevProduct:678". */
  name: z.string(),
  productType: z.enum(['gamepass', 'devproduct', 'subscription', 'other']),
  productId: z.string().nullable(),
  purchases: z.number().int(),
  buyers: z.number().int(),
  robux: z.number(),
  /** Buyers / active users in range. */
  conversion: z.number().nullable(),
  firstPurchaseAt: z.iso.datetime().nullable(),
  /** Share of all purchase robux in range. */
  revenueShare: z.number(),
});

export const ProductsResultSchema = z.object({
  totals: z.object({
    robux: z.number(),
    purchases: z.number().int(),
    payers: z.number().int(),
    activeUsers: z.number().int(),
    arpdau: z.number().nullable(),
    arppu: z.number().nullable(),
    payerConversion: z.number().nullable(),
    firstTimePayers: z.number().int(),
  }),
  products: z.array(ProductPerformanceSchema),
  meta: z.object({ isDemo: z.boolean(), notes: z.array(z.string()) }),
});
export type ProductsResultDto = z.infer<typeof ProductsResultSchema>;

// ───────────── Saved analyses and dashboards ─────────────

export const AnalysisVisibilitySchema = z.enum(['PRIVATE', 'STUDIO']);

export const SaveAnalysisRequestSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('QUERY'),
      name: z.string().trim().min(1).max(100),
      definition: AnalyticsQuerySchema,
      visibility: AnalysisVisibilitySchema.default('STUDIO'),
    })
    .strict(),
  z
    .object({
      kind: z.literal('FUNNEL'),
      name: z.string().trim().min(1).max(100),
      definition: FunnelDefinitionSchema,
      visibility: AnalysisVisibilitySchema.default('STUDIO'),
    })
    .strict(),
]);
export type SaveAnalysisRequest = z.infer<typeof SaveAnalysisRequestSchema>;

export const SavedAnalysisSchema = z.object({
  id: IdSchema,
  kind: z.enum(['QUERY', 'FUNNEL']),
  name: z.string(),
  definition: z.unknown(),
  visibility: AnalysisVisibilitySchema,
  createdById: IdSchema,
  createdByName: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});
export type SavedAnalysisDto = z.infer<typeof SavedAnalysisSchema>;

export const DashboardWidgetSchema = z
  .object({
    id: z.string().min(1).max(40),
    title: z.string().trim().min(1).max(80),
    chart: z.enum(['line', 'area', 'bar', 'kpi', 'table']),
    query: z.lazy(() => AnalyticsQuerySchema),
    /** Grid position in a 12-column layout. */
    x: z.number().int().min(0).max(11),
    y: z.number().int().min(0).max(200),
    w: z.number().int().min(2).max(12),
    h: z.number().int().min(1).max(8),
  })
  .strict();
export type DashboardWidget = z.infer<typeof DashboardWidgetSchema>;

export const SaveDashboardRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    widgets: z.array(DashboardWidgetSchema).max(24),
    visibility: AnalysisVisibilitySchema.default('STUDIO'),
  })
  .strict();
export type SaveDashboardRequest = z.infer<typeof SaveDashboardRequestSchema>;

export const DashboardSchema = z.object({
  id: IdSchema,
  name: z.string(),
  widgets: z.array(DashboardWidgetSchema),
  visibility: AnalysisVisibilitySchema,
  createdById: IdSchema,
  updatedAt: z.iso.datetime(),
  /** Built-in dashboards (Overview, Engagement, ...) are read-only and have no id. */
  predefined: z.boolean(),
});
export type DashboardDto = z.infer<typeof DashboardSchema>;

export const AnalysisParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, analysisId: IdSchema })
  .strict();
export const DashboardParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, dashboardId: IdSchema })
  .strict();

// ───────────── Anomalies ─────────────

export const AnomalySchema = z.object({
  id: IdSchema,
  source: MetricSourceSchema,
  metric: z.string(),
  label: z.string(),
  day: Day,
  value: z.number(),
  expected: z.number(),
  score: z.number(),
  direction: z.enum(['up', 'down']),
  /** Whether the move is good or bad for the game. */
  impact: z.enum(['good', 'bad', 'neutral']),
  status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']),
  detectedAt: z.iso.datetime(),
  /**
   * `day`: one unusual day against the trailing 28 (score is a robust z-score). `decline`: the
   * last 7 days' average against the 7 before (value and expected are averages, score is the
   * relative change, e.g. -0.27).
   */
  kind: z.enum(['day', 'decline']),
});
export type AnomalyDto = z.infer<typeof AnomalySchema>;

export const UpdateAnomalyRequestSchema = z
  .object({ status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']) })
  .strict();
export const AnomalyParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, anomalyId: IdSchema })
  .strict();

/** Re-exported so callers can validate event names in funnel steps the same way as ingest. */
export { EventNameSchema as AnalyticsEventNameSchema };

// ───────────── Charts in AI answers ─────────────

/**
 * A chart the AI puts in its answer: one metric over the last N UTC days. The input is flat so
 * the run's step record keeps it, and the app redraws the chart from it with live data.
 */
export const ShowChartSchema = z
  .object({
    projectId: IdSchema,
    metric: MetricIdSchema,
    days: z.number().int().min(7).max(90).default(28),
    split: SplitDimensionSchema.default('none'),
    compare: z.boolean().default(false),
    title: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
export type ShowChart = z.infer<typeof ShowChartSchema>;

/** The query behind a chart, for the N days up to and including the day it was drawn. */
export function chartQuery(chart: ShowChart, drawnAt: Date): AnalyticsQuery {
  const to = drawnAt.toISOString().slice(0, 10);
  const from = new Date(drawnAt.getTime() - (chart.days - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return {
    metric: chart.metric,
    from,
    to,
    granularity: 'day',
    split: chart.split,
    splitLimit: 5,
    filters: [],
    compare: chart.compare ? 'previous_period' : 'none',
    environment: 'LIVE',
  };
}

// ───────────── First 10 minutes ─────────────

export const FirstMinutesQuerySchema = z.object({ from: Day, to: Day }).strict();
export type FirstMinutesQuery = z.infer<typeof FirstMinutesQuerySchema>;

export const FirstMinutesStepSchema = z.object({
  label: z.string(),
  /** New players who reached this step on the most common path. */
  players: z.number().int(),
  /** Of those, how many did nothing tracked after it in their first 10 minutes. */
  leftHere: z.number().int(),
});

export const FirstMinutesResultSchema = z.object({
  /** New players (first seen in the range) whose first 10 minutes were read. */
  players: z.number().int(),
  /** True when only the first players were read, to keep the query fast. */
  sampled: z.boolean(),
  /** The most common path, step by step, with the drop at each step. */
  steps: z.array(FirstMinutesStepSchema),
  /** The top full paths and how many players took each. */
  paths: z.array(z.object({ steps: z.array(z.string()), players: z.number().int() })),
  /** Median distinct steps a new player's first 10 minutes shows. */
  medianSteps: z.number(),
  /** Too few tracked events to read paths well: suggest events to add. */
  tooFewEvents: z.boolean(),
});
export type FirstMinutesResultDto = z.infer<typeof FirstMinutesResultSchema>;

// ───────────── Price simulator ─────────────

export const PriceSimQuerySchema = z.object({ from: Day, to: Day }).strict();
export type PriceSimQuery = z.infer<typeof PriceSimQuerySchema>;

/** Lifetime Robux a buyer has spent in this game: under 500, 500 to 4,999, 5,000 and up. */
export const SpenderTierSchema = z.enum(['light', 'regular', 'big']);
export type SpenderTier = z.infer<typeof SpenderTierSchema>;
export const PricePlatformSchema = z.enum(['desktop', 'mobile', 'console', 'other']);
export const PriceRegionSchema = z.enum(['na', 'europe', 'latam', 'apac', 'other']);

/** Buyers of one product who share a tier, platform, region and highest single purchase. */
export const PriceBuyerGroupSchema = z.object({
  tier: SpenderTierSchema,
  platform: PricePlatformSchema,
  region: PriceRegionSchema,
  /** The most Robux this buyer paid for any single purchase in the game, rounded. */
  maxPaid: z.number().int(),
  buyers: z.number().int(),
});
export type PriceBuyerGroupDto = z.infer<typeof PriceBuyerGroupSchema>;

export const PriceSimProductSchema = z.object({
  name: z.string(),
  productType: z.enum(['gamepass', 'devproduct', 'subscription', 'other']),
  productId: z.string().nullable(),
  /** The price most buyers paid in the range, in Robux. */
  price: z.number().int(),
  purchases: z.number().int(),
  buyers: z.number().int(),
  groups: z.array(PriceBuyerGroupSchema),
});
export type PriceSimProductDto = z.infer<typeof PriceSimProductSchema>;

export const PriceSimResultSchema = z.object({
  /** Distinct players who bought anything in the range (SDK purchase events). */
  payers: z.number().int(),
  /** The top products by Robux, each with its buyers grouped. */
  products: z.array(PriceSimProductSchema),
});
export type PriceSimResultDto = z.infer<typeof PriceSimResultSchema>;
