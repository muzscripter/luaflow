import { z } from 'zod';
import { IdSchema } from './common.js';
import { HealthAvailabilitySchema } from './health.js';

// ───────────── Roblox analytics insights ─────────────

/** Metrics shipLua reads from the Analytics Query API, by their documented Roblox names. */
export const INSIGHT_METRICS = [
  'DailyActiveUsers',
  'ForwardD1Retention',
  'ForwardD7Retention',
  'AverageSessionLengthMinutes',
  'ClientCrashRate15m',
  'DailyRevenue',
  'PayingUsersCVR',
  'PeakConcurrentPlayers',
  'AveragePlayTimeMinutesPerDAU',
  'ForwardD30Retention',
] as const;
export const InsightMetricIdSchema = z.enum(INSIGHT_METRICS);
export type InsightMetricId = z.infer<typeof InsightMetricIdSchema>;

/** Roblox's rating of a data point. Anything but Valid may still change. */
export const MetricPointStatusSchema = z.enum([
  'Valid',
  'Projected',
  'NotStatisticallySignificant',
]);

export const MetricPointSchema = z.object({
  /** UTC day, YYYY-MM-DD. */
  date: z.string(),
  value: z.number(),
  status: MetricPointStatusSchema.nullable(),
});
export type MetricPointDto = z.infer<typeof MetricPointSchema>;

/** Where a metric citation opens: the Insights page, on this metric. */
export const MetricTargetSchema = z.object({
  type: z.literal('metric'),
  projectId: IdSchema,
  metric: z.string(),
});

export const InsightMetricSchema = z.object({
  /** "metric:{projectId}:{metric}", so an AI answer can cite it. */
  ref: z.string(),
  metric: InsightMetricIdSchema,
  label: z.string(),
  description: z.string(),
  unit: z.enum(['share', 'count', 'minutes', 'robux', 'percent']),
  /** Which way is good for the game. */
  better: z.enum(['higher', 'lower']),
  group: z.enum(['engagement', 'stability', 'monetization']),
  target: MetricTargetSchema,
  points: z.array(MetricPointSchema),
  /** Average of the last 7 days with data, and of the 7 before them. */
  recent: z.number().nullable(),
  prior: z.number().nullable(),
  /** (recent - prior) / prior; null when either side is missing. */
  change: z.number().nullable(),
  trend: z.enum(['better', 'worse', 'steady', 'unknown']),
  /** True when some recent points are Projected or not statistically significant. */
  tentative: z.boolean(),
  fetch: z
    .object({
      outcome: z.enum(['OK', 'EMPTY', 'UNAVAILABLE', 'ERROR']),
      fetchedAt: z.iso.datetime(),
      errorMessage: z.string().nullable(),
    })
    .nullable(),
});
export type InsightMetricDto = z.infer<typeof InsightMetricSchema>;

/** Benchmarks are an experimental Roblox API; every view of them says so. */
export const InsightBenchmarkSchema = z.object({
  metric: InsightMetricIdSchema,
  label: z.string(),
  /** e.g. "50" and "90" percentile values for similar experiences. */
  percentiles: z.array(z.object({ percentile: z.string(), value: z.number() })),
  fetchedAt: z.iso.datetime(),
});
export type InsightBenchmarkDto = z.infer<typeof InsightBenchmarkSchema>;

export const InsightsOverviewSchema = z.object({
  project: z.object({ id: IdSchema, name: z.string() }),
  availability: HealthAvailabilitySchema,
  /** True when any number came from the demo adapter or a demo connection. */
  isMock: z.boolean(),
  /** True while a refresh job is queued or running. */
  refreshing: z.boolean(),
  /** When the oldest metric is due to be read again, if ever. */
  staleAfter: z.iso.datetime().nullable(),
  metrics: z.array(InsightMetricSchema),
  benchmarks: z.array(InsightBenchmarkSchema),
});
export type InsightsOverviewDto = z.infer<typeof InsightsOverviewSchema>;

export const InsightsQuerySchema = z.object({ projectId: IdSchema }).strict();

// ───────────── After a release ─────────────

export const ReleaseImpactRowSchema = InsightMetricSchema.pick({
  ref: true,
  metric: true,
  label: true,
  unit: true,
  better: true,
  target: true,
}).extend({
  before: z.number().nullable(),
  after: z.number().nullable(),
  change: z.number().nullable(),
  /** worse/better only when both sides have at least 3 days and the move passes the threshold. */
  verdict: z.enum(['worse', 'better', 'steady', 'not_enough_data']),
  daysBefore: z.number().int(),
  daysAfter: z.number().int(),
  tentative: z.boolean(),
  /** A plain sentence about what moved. Never claims a cause. */
  statement: z.string(),
});
export type ReleaseImpactRowDto = z.infer<typeof ReleaseImpactRowSchema>;

export const ReleaseImpactSchema = z.object({
  release: z.object({ id: IdSchema, name: z.string(), releasedAt: z.iso.datetime().nullable() }),
  project: z.object({ id: IdSchema, name: z.string() }).nullable(),
  /** Why there is no comparison, when there is none. */
  unavailable: z.string().nullable(),
  windowDays: z.number().int(),
  isMock: z.boolean(),
  rows: z.array(ReleaseImpactRowSchema),
});
export type ReleaseImpactDto = z.infer<typeof ReleaseImpactSchema>;

/** A deterministic check that found a metric moving after a release. Not a diagnosis. */
export const InsightSignalSchema = z.object({
  id: z.string(),
  level: z.enum(['warning', 'info']),
  project: z.object({ id: IdSchema, name: z.string() }),
  release: z.object({ id: IdSchema, name: z.string() }),
  row: ReleaseImpactRowSchema,
  isMock: z.boolean(),
  /** The member's own "Was this helpful?" answer, null until they give one. */
  helpful: z.boolean().nullable(),
});
export type InsightSignalDto = z.infer<typeof InsightSignalSchema>;

/** "Was this helpful?" on one insight. Stored per member; answering again replaces it. */
export const InsightFeedbackRequestSchema = z
  .object({
    insightId: z.string().min(1).max(200),
    projectId: IdSchema,
    metric: InsightMetricIdSchema,
    helpful: z.boolean(),
  })
  .strict();
export type InsightFeedbackRequest = z.infer<typeof InsightFeedbackRequestSchema>;

// ───────────── Advertising readiness ─────────────

/**
 * What to do about paid ads, from where new players come from (Roblox's acquisition sources):
 * when Home recommendations already bring more players than ads, spend can come down.
 */
export const AdVerdictSchema = z.enum([
  /** Home recommendations bring clearly more new players than ads: lower spend step by step. */
  'lower_ad_spend',
  /** Ads and organic discovery both pull their weight: keep the budget, watch the mix. */
  'keep_ad_spend',
  /** Ads bring most new players and Home has not picked the game up: keep a capped budget. */
  'ads_carry_growth',
  /** No ad traffic and little discovery: a small capped test can give the algorithm data. */
  'try_small_test',
  /** No ad traffic and Home already brings players: no need to pay yet. */
  'skip_ads',
  /** Too few new players in the window to read the mix. */
  'collect_more_data',
  /** Roblox has not returned acquisition sources for this game (yet). */
  'no_source_data',
]);
export type AdVerdict = z.infer<typeof AdVerdictSchema>;

export const AcquisitionGroupSchema = z.enum([
  'home',
  'ads',
  'search',
  'charts',
  'friends',
  'other',
]);
export type AcquisitionGroup = z.infer<typeof AcquisitionGroupSchema>;

export const AcquisitionMixSchema = z.object({
  /** Length of the window read from Roblox, in days. */
  days: z.number().int(),
  /** New-player sources only: returning players (Continue play) are left out. */
  totalPlayers: z.number(),
  groups: z.array(
    z.object({
      group: AcquisitionGroupSchema,
      label: z.string(),
      players: z.number(),
      share: z.number(),
    }),
  ),
  /** Each source exactly as Roblox named it, with shipLua's group. */
  sources: z.array(
    z.object({
      source: z.string(),
      label: z.string(),
      group: AcquisitionGroupSchema.or(z.literal('returning')),
      players: z.number(),
    }),
  ),
  fetchedAt: z.iso.datetime(),
});
export type AcquisitionMixDto = z.infer<typeof AcquisitionMixSchema>;

export const AdReadinessSchema = z.object({
  project: z.object({ id: IdSchema, name: z.string() }),
  verdict: AdVerdictSchema,
  headline: z.string(),
  /** Where new players came from over the window, or null before Roblox returned it. */
  mix: AcquisitionMixSchema.nullable(),
  /** Concrete next steps for the ad budget, each a rule of thumb shipLua says it is. */
  advice: z.array(z.string()),
  /** Context next to the mix (retention), never a gate on the verdict. */
  checks: z.array(
    z.object({
      ref: z.string(),
      metric: InsightMetricIdSchema,
      label: z.string(),
      target: MetricTargetSchema,
      value: z.number().nullable(),
      unit: InsightMetricSchema.shape.unit,
      /** What it is compared with, and where that bar came from. */
      bar: z.number().nullable(),
      barSource: z.enum(['benchmark', 'rule_of_thumb']).nullable(),
      passes: z.boolean().nullable(),
      text: z.string(),
    }),
  ),
  /** Things shipLua cannot know, said plainly: spend, CPI and ROAS need numbers you enter. */
  limits: z.array(z.string()),
  isMock: z.boolean(),
});
export type AdReadinessDto = z.infer<typeof AdReadinessSchema>;

// ───────────── Campaign plans (entered by hand) ─────────────

export const CampaignStatusSchema = z.enum(['PLANNED', 'RUNNING', 'ENDED', 'CANCELED']);

const Money = z.number().nonnegative().max(10_000_000).multipleOf(0.01);
const Count = z.number().int().nonnegative().max(2_000_000_000);
const Day = z.iso.date();

export const SaveCampaignPlanRequestSchema = z
  .object({
    projectId: IdSchema,
    name: z.string().trim().min(1, 'Give it a name').max(100),
    goal: z.string().trim().max(500).nullable().optional(),
    channel: z.string().trim().max(60).nullable().optional(),
    status: CampaignStatusSchema.optional(),
    budget: Money.nullable().optional(),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code')
      .optional(),
    startsOn: Day.nullable().optional(),
    endsOn: Day.nullable().optional(),
    spend: Money.nullable().optional(),
    impressions: Count.nullable().optional(),
    clicks: Count.nullable().optional(),
    plays: Count.nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict()
  .refine((v) => !v.startsOn || !v.endsOn || v.startsOn <= v.endsOn, {
    message: 'The end date is before the start date',
    path: ['endsOn'],
  });
export type SaveCampaignPlanRequest = z.infer<typeof SaveCampaignPlanRequestSchema>;

export const CampaignPlanSchema = z.object({
  id: IdSchema,
  project: z.object({ id: IdSchema, name: z.string() }),
  name: z.string(),
  goal: z.string().nullable(),
  channel: z.string().nullable(),
  status: CampaignStatusSchema,
  budget: z.number().nullable(),
  currency: z.string(),
  startsOn: z.string().nullable(),
  endsOn: z.string().nullable(),
  spend: z.number().nullable(),
  impressions: z.number().int().nullable(),
  clicks: z.number().int().nullable(),
  plays: z.number().int().nullable(),
  notes: z.string().nullable(),
  /** Worked out only from the numbers entered above; null when one is missing. */
  derived: z.object({
    costPerPlay: z.number().nullable(),
    clickThroughRate: z.number().nullable(),
  }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type CampaignPlanDto = z.infer<typeof CampaignPlanSchema>;

// ───────────── Roblox alert webhooks ─────────────

export const SaveAnalyticsWebhookRequestSchema = z
  .object({
    projectId: IdSchema,
    /** The secret entered in Creator Hub when the webhook was made. Stored sealed. */
    secret: z.string().min(16, 'Use at least 16 characters').max(200),
  })
  .strict();
export type SaveAnalyticsWebhookRequest = z.infer<typeof SaveAnalyticsWebhookRequestSchema>;

export const AnalyticsWebhookSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  /** Paste this into Creator Hub as the webhook URL. */
  url: z.string(),
  createdAt: z.iso.datetime(),
  lastReceivedAt: z.iso.datetime().nullable(),
  recent: z.array(
    z.object({
      id: IdSchema,
      eventType: z.string(),
      eventTime: z.iso.datetime().nullable(),
      outcome: z.string(),
      receivedAt: z.iso.datetime(),
    }),
  ),
});
export type AnalyticsWebhookDto = z.infer<typeof AnalyticsWebhookSchema>;

// ───────────── Who can read analytics, per experience ─────────────

export const AnalyticsAccessStateSchema = z.enum([
  'connected',
  'missing_permission',
  'not_connected',
  'needs_universe',
  'not_checked',
  'error',
]);
export type AnalyticsAccessState = z.infer<typeof AnalyticsAccessStateSchema>;

export const AnalyticsAccessRowSchema = z.object({
  project: z.object({ id: IdSchema, name: z.string(), robloxUniverseId: z.string().nullable() }),
  state: AnalyticsAccessStateSchema,
  /** One plain sentence about where things stand. */
  detail: z.string(),
  /** Who owns the experience on Roblox, when shipLua has read it. */
  owner: z.object({ kind: z.enum(['user', 'group']), id: z.string() }).nullable(),
  /** Who has to approve access on Roblox, in plain words. */
  approver: z.string(),
  /** What to do next, in order. Empty when connected. */
  steps: z.array(z.string()),
  /** The connection that reads analytics, or the one missing the permission. */
  connection: z
    .object({
      id: IdSchema,
      label: z.string(),
      method: z.enum(['ROBLOX_OAUTH', 'ROBLOX_API_KEY']),
      isMock: z.boolean(),
    })
    .nullable(),
  checkedAt: z.iso.datetime().nullable(),
  /** When Roblox metrics for this experience were last read successfully; null if never. */
  lastSyncAt: z.iso.datetime().nullable(),
});
export type AnalyticsAccessRowDto = z.infer<typeof AnalyticsAccessRowSchema>;

// ───────────── Suggestions for a new conversation ─────────────

export const SuggestionsQuerySchema = z
  .object({ projectId: IdSchema.optional(), today: z.iso.date().optional() })
  .strict();
export type SuggestionsQuery = z.infer<typeof SuggestionsQuerySchema>;

/**
 * Something worth asking the AI about, found by a fixed check over stored data (a season with
 * nothing planned, a metric that moved, a campaign running while the game is unstable). The
 * check is plain code; the AI only answers the prompt once a member picks it.
 */
export const AiSuggestionSchema = z.object({
  id: z.string(),
  kind: z.enum(['season', 'release_signal', 'ads', 'stability']),
  /** Short text for the chip. */
  title: z.string(),
  /** Why it is suggested, one sentence. */
  reason: z.string(),
  /** The question sent to the AI when picked. */
  prompt: z.string(),
  projectId: IdSchema.nullable(),
  releaseId: IdSchema.nullable(),
  eventId: IdSchema.nullable(),
});
export type AiSuggestionDto = z.infer<typeof AiSuggestionSchema>;
