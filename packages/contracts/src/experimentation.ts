import { z } from 'zod';
import { IdSchema } from './common.js';
import { EventCategorySchema } from './analytics-ingest.js';

// ───────────── Segments ─────────────
// A condition tree over a player's shipLua totals (analytics_players) plus "did event" checks.
// Evaluated server-side only; the game never sees definitions or other players' data.

export const SEGMENT_FIELDS = [
  'sessions',
  'playtime_seconds',
  'purchases',
  'robux_spent',
  'is_payer',
  'first_seen_days_ago',
  'last_seen_days_ago',
  'country',
  'platform',
  'last_build',
  'level',
] as const;
export const SegmentFieldSchema = z.enum(SEGMENT_FIELDS);
export type SegmentField = z.infer<typeof SegmentFieldSchema>;

export const SegmentOperatorSchema = z.enum([
  'gt',
  'gte',
  'lt',
  'lte',
  'eq',
  'neq',
  'in',
  'not_in',
]);

export const SegmentConditionSchema = z
  .object({
    type: z.literal('condition'),
    field: SegmentFieldSchema,
    operator: SegmentOperatorSchema,
    value: z.union([
      z.number().finite(),
      z.boolean(),
      z.string().max(40),
      z.array(z.string().max(40)).min(1).max(50),
    ]),
  })
  .strict();

export const SegmentEventConditionSchema = z
  .object({
    type: z.literal('event'),
    category: EventCategorySchema,
    /** Exact name or a "Prefix:*" wildcard. */
    name: z.string().min(1).max(160),
    /** "did" = at least minCount times; "did_not" = fewer than minCount times. */
    operator: z.enum(['did', 'did_not']),
    minCount: z.number().int().min(1).max(10_000).default(1),
    /** Look back this many days (max 90, raw events are kept 90 days by default). */
    withinDays: z.number().int().min(1).max(90).default(30),
  })
  .strict();

export type SegmentNode =
  | z.infer<typeof SegmentConditionSchema>
  | z.infer<typeof SegmentEventConditionSchema>
  | { type: 'group'; op: 'and' | 'or'; conditions: SegmentNode[] };

export const SegmentNodeSchema: z.ZodType<SegmentNode> = z.lazy(() =>
  z.union([
    SegmentConditionSchema,
    SegmentEventConditionSchema,
    z
      .object({
        type: z.literal('group'),
        op: z.enum(['and', 'or']),
        conditions: z.array(SegmentNodeSchema).min(1).max(20),
      })
      .strict(),
  ]),
);

/** Root is always a group; nesting is limited to three levels. */
export const SegmentDefinitionSchema = z
  .object({
    type: z.literal('group'),
    op: z.enum(['and', 'or']),
    conditions: z.array(SegmentNodeSchema).min(1).max(20),
  })
  .strict()
  .refine((d) => depth(d) <= 3, 'Groups can be nested at most three levels deep');
export type SegmentDefinition = z.infer<typeof SegmentDefinitionSchema>;

function depth(node: SegmentNode): number {
  return node.type === 'group' ? 1 + Math.max(0, ...node.conditions.map(depth)) : 0;
}

export const SaveSegmentRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(500).nullable().default(null),
    definition: SegmentDefinitionSchema,
  })
  .strict();
export type SaveSegmentRequest = z.infer<typeof SaveSegmentRequestSchema>;

export const SegmentSchema = z.object({
  id: IdSchema,
  name: z.string(),
  description: z.string().nullable(),
  definition: SegmentDefinitionSchema,
  status: z.enum(['ACTIVE', 'ARCHIVED']),
  /** Cached member count; null until first counted or after the definition changed. */
  lastSize: z.number().int().nullable(),
  /** Players seen in the last 30 days when lastSize was counted. */
  lastActivePlayers: z.number().int().nullable(),
  lastEstimatedAt: z.iso.datetime().nullable(),
  usedBy: z.object({ experiments: z.number().int(), configRules: z.number().int() }),
  createdById: IdSchema,
  updatedAt: z.iso.datetime(),
});
export type SegmentDto = z.infer<typeof SegmentSchema>;

export const SegmentEstimateSchema = z.object({
  size: z.number().int(),
  /** Players seen in the last 30 days, for "x% of active players". */
  activePlayers: z.number().int(),
  share: z.number().nullable(),
  estimatedAt: z.iso.datetime(),
});
export type SegmentEstimateDto = z.infer<typeof SegmentEstimateSchema>;

/** A saved segment's member count is reused for this long before it is counted again. */
export const SEGMENT_SIZE_TTL_MS = 15 * 60_000;

/** A saved segment's size: the cached count while fresh, otherwise counted again and stored. */
export const SegmentSizeSchema = SegmentEstimateSchema.extend({ cached: z.boolean() });
export type SegmentSizeDto = z.infer<typeof SegmentSizeSchema>;

export const SegmentParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, segmentId: IdSchema })
  .strict();

// ───────────── Experiments ─────────────

/** Metrics an experiment can be judged on, all per enrolled player from SDK data. */
export const EXPERIMENT_METRICS = [
  'd1_retention',
  'd7_retention',
  'sessions_per_user',
  'playtime_per_user',
  'payer_conversion',
  'revenue_per_user',
  'error_rate',
] as const;
export const ExperimentMetricSchema = z.enum(EXPERIMENT_METRICS);
export type ExperimentMetric = z.infer<typeof ExperimentMetricSchema>;

export const ExperimentStatusSchema = z.enum([
  'DRAFT',
  'SCHEDULED',
  'RUNNING',
  'COMPLETED',
  'CANCELED',
  'ARCHIVED',
]);
export type ExperimentStatusDto = z.infer<typeof ExperimentStatusSchema>;

export const ConfigKeySchema = z
  .string()
  .regex(
    /^[A-Za-z][A-Za-z0-9_]{1,63}$/,
    'Use PascalCase like StartingCoins: letters, digits or _, starting with a letter',
  );

const JsonValue = z.union([
  z.boolean(),
  z.number().finite(),
  z.string().max(2000),
  z.record(z.string(), z.unknown()),
  z.array(z.unknown()),
]);

export const ExperimentVariantInputSchema = z
  .object({
    key: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/),
    name: z.string().trim().min(1).max(100),
    isControl: z.boolean(),
    allocation: z.number().int().min(1).max(100),
    value: JsonValue,
  })
  .strict();

export const SaveExperimentRequestSchema = z
  .object({
    key: ConfigKeySchema,
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(1000).nullable().default(null),
    hypothesis: z.string().trim().max(1000).nullable().default(null),
    targetBuild: z.string().trim().max(40).nullable().default(null),
    segmentId: IdSchema.nullable().default(null),
    enrollmentPercent: z.number().int().min(1).max(100).default(100),
    primaryMetric: ExperimentMetricSchema,
    guardrailMetrics: z.array(ExperimentMetricSchema).max(5).default([]),
    plannedMde: z.number().min(0.005).max(1).nullable().default(null),
    plannedStartAt: z.iso.datetime().nullable().default(null),
    plannedEndAt: z.iso.datetime().nullable().default(null),
    variants: z.array(ExperimentVariantInputSchema).min(2).max(5),
  })
  .strict()
  .refine((e) => e.variants.filter((v) => v.isControl).length === 1, {
    message: 'Exactly one variant must be the control',
    path: ['variants'],
  })
  .refine((e) => e.variants.reduce((sum, v) => sum + v.allocation, 0) === 100, {
    message: 'Variant allocations must add up to 100',
    path: ['variants'],
  })
  .refine((e) => new Set(e.variants.map((v) => v.key)).size === e.variants.length, {
    message: 'Variant keys must be unique',
    path: ['variants'],
  })
  .refine((e) => !e.guardrailMetrics.includes(e.primaryMetric), {
    message: 'The primary metric cannot also be a guardrail',
    path: ['guardrailMetrics'],
  });
export type SaveExperimentRequest = z.infer<typeof SaveExperimentRequestSchema>;

/** Status changes are separate actions: launching and stopping need a person with release rights. */
export const ExperimentTransitionRequestSchema = z
  .object({
    action: z.enum(['schedule', 'start', 'stop', 'cancel', 'archive']),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

export const ExperimentDecisionRequestSchema = z
  .object({
    decision: z.enum(['SHIP_VARIANT', 'KEEP_CONTROL', 'INCONCLUSIVE']),
    variantKey: z.string().max(40).nullable().default(null),
    note: z.string().trim().max(1000).nullable().default(null),
  })
  .strict();

export const ExperimentSchema = z.object({
  id: IdSchema,
  key: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  hypothesis: z.string().nullable(),
  status: ExperimentStatusSchema,
  targetBuild: z.string().nullable(),
  segment: z.object({ id: IdSchema, name: z.string() }).nullable(),
  enrollmentPercent: z.number().int(),
  primaryMetric: ExperimentMetricSchema,
  guardrailMetrics: z.array(ExperimentMetricSchema),
  plannedMde: z.number().nullable(),
  plannedStartAt: z.iso.datetime().nullable(),
  plannedEndAt: z.iso.datetime().nullable(),
  startedAt: z.iso.datetime().nullable(),
  endedAt: z.iso.datetime().nullable(),
  approvedBy: z.string().nullable(),
  decision: z.enum(['SHIP_VARIANT', 'KEEP_CONTROL', 'INCONCLUSIVE']).nullable(),
  decisionVariant: z.string().nullable(),
  decisionNote: z.string().nullable(),
  variants: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      isControl: z.boolean(),
      allocation: z.number().int(),
      value: z.unknown(),
    }),
  ),
  exposures: z.number().int(),
  /** Who drafted it when an AI did (agent name or token label); null for a person's own. */
  proposedBy: z.string().nullable(),
  /** An AI draft waits for a person to accept it before it can be scheduled or started. */
  proposalPending: z.boolean(),
  /** The playbook idea it tests, when there is one. */
  playbookRef: z.string().nullable(),
  createdById: IdSchema,
  updatedAt: z.iso.datetime(),
});
export type ExperimentDto = z.infer<typeof ExperimentSchema>;

export const ExperimentListQuerySchema = z
  .object({
    status: z.union([ExperimentStatusSchema, z.literal('ALL')]).default('ALL'),
    q: z.string().max(100).optional(),
  })
  .strict();

export const MetricEstimateSchema = z.object({
  /** Mean of the per-player metric (a share for retention and conversion). */
  mean: z.number().nullable(),
  /** 95% confidence interval of the mean. */
  ci: z.tuple([z.number(), z.number()]).nullable(),
  users: z.number().int(),
});

export const VariantResultSchema = z.object({
  key: z.string(),
  name: z.string(),
  isControl: z.boolean(),
  /** Players exposed and old enough for the metric (e.g. D7 needs 7 days). */
  users: z.number().int(),
  exposed: z.number().int(),
  primary: MetricEstimateSchema,
  /** Relative lift over control and its 95% interval; null for the control. */
  lift: z.number().nullable(),
  liftCi: z.tuple([z.number(), z.number()]).nullable(),
  pValue: z.number().nullable(),
  guardrails: z.array(
    z.object({
      metric: ExperimentMetricSchema,
      estimate: MetricEstimateSchema,
      lift: z.number().nullable(),
      pValue: z.number().nullable(),
      /** True when the guardrail is significantly worse than control. */
      harmed: z.boolean(),
    }),
  ),
});

export const ExperimentResultsSchema = z.object({
  experimentId: IdSchema,
  primaryMetric: ExperimentMetricSchema,
  variants: z.array(VariantResultSchema),
  /** Sample ratio mismatch: chi-square test of exposures vs planned allocation. */
  srm: z.object({ pValue: z.number().nullable(), mismatch: z.boolean() }),
  /** Players per variant needed to detect plannedMde at 80% power, alpha 0.05. */
  requiredPerVariant: z.number().int().nullable(),
  verdict: z.enum([
    'collecting',
    'not_enough_data',
    'variant_better',
    'variant_worse',
    'no_detectable_difference',
    'guardrail_harm',
    'srm_warning',
  ]),
  /** Plain explanation of the verdict, never claiming more than the numbers show. */
  summary: z.string(),
  /** Limits on how far the verdict can be trusted: early peeks, short runs, many variants. */
  caveats: z.array(z.string()),
  /**
   * Once the test has ended, the decision the numbers support; null while it runs or when the
   * data cannot support one (too few players, sample ratio mismatch). A person still decides.
   */
  suggestedDecision: z
    .object({
      decision: z.enum(['SHIP_VARIANT', 'KEEP_CONTROL', 'INCONCLUSIVE']),
      variantKey: z.string().nullable(),
      reason: z.string(),
    })
    .nullable(),
  computedAt: z.iso.datetime(),
  isDemo: z.boolean(),
});
export type ExperimentResultsDto = z.infer<typeof ExperimentResultsSchema>;

/** Inputs for sizing a test before it is drafted: how many players and days it needs. */
export const ExperimentPlanRequestSchema = z
  .object({
    primaryMetric: ExperimentMetricSchema,
    /** Smallest relative change worth detecting (0.1 = 10%). */
    plannedMde: z.number().min(0.005).max(1),
    variants: z.number().int().min(2).max(5).default(2),
    enrollmentPercent: z.number().int().min(1).max(100).default(100),
  })
  .strict();
export type ExperimentPlanRequest = z.infer<typeof ExperimentPlanRequestSchema>;

export const ExperimentPlanSchema = z.object({
  primaryMetric: ExperimentMetricSchema,
  plannedMde: z.number(),
  variants: z.number().int(),
  enrollmentPercent: z.number().int(),
  /** The metric over the last 28 days of shipLua SDK data, per player; null without data. */
  baseline: z.object({ mean: z.number().nullable(), users: z.number().int() }),
  /** Players per variant for 80% power at alpha 0.05; null when the baseline is too thin. */
  requiredPerVariant: z.number().int().nullable(),
  /** Distinct players the last 28 days would have enrolled; the basis for the run time. */
  reach28d: z.number().int(),
  /** Days the test should run at recent traffic, at least 7; null when 28 days are not enough. */
  estimatedDays: z.number().int().nullable(),
  /** Plain explanation of the estimate and its limits. */
  summary: z.string(),
});
export type ExperimentPlanDto = z.infer<typeof ExperimentPlanSchema>;

export const ExperimentParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, experimentId: IdSchema })
  .strict();

// ───────────── Remote configs ─────────────

export const RemoteConfigTypeSchema = z.enum(['BOOLEAN', 'NUMBER', 'STRING', 'JSON']);

export const RemoteConfigRuleInputSchema = z
  .object({
    segmentId: IdSchema.nullable().default(null),
    rolloutPercent: z.number().int().min(1).max(100).default(100),
    value: JsonValue,
    startsAt: z.iso.datetime().nullable().default(null),
    endsAt: z.iso.datetime().nullable().default(null),
    enabled: z.boolean().default(true),
  })
  .strict();

export const SaveRemoteConfigRequestSchema = z
  .object({
    key: ConfigKeySchema,
    description: z.string().trim().max(500).nullable().default(null),
    valueType: RemoteConfigTypeSchema,
    defaultValue: JsonValue,
    constraints: z
      .object({
        min: z.number().finite().optional(),
        max: z.number().finite().optional(),
        options: z.array(z.string().max(100)).max(50).optional(),
      })
      .strict()
      .nullable()
      .default(null),
    testValue: JsonValue.nullable().default(null),
    /** In priority order: the first matching rule wins. */
    rules: z.array(RemoteConfigRuleInputSchema).max(20).default([]),
    note: z.string().trim().max(300).nullable().default(null),
  })
  .strict();
export type SaveRemoteConfigRequest = z.infer<typeof SaveRemoteConfigRequestSchema>;

export const RemoteConfigSchema = z.object({
  id: IdSchema,
  key: z.string(),
  description: z.string().nullable(),
  valueType: RemoteConfigTypeSchema,
  defaultValue: z.unknown(),
  constraints: z
    .object({
      min: z.number().optional(),
      max: z.number().optional(),
      options: z.array(z.string()).optional(),
    })
    .nullable(),
  testValue: z.unknown().nullable(),
  status: z.enum(['ACTIVE', 'ARCHIVED']),
  version: z.number().int(),
  rules: z.array(
    z.object({
      id: IdSchema,
      priority: z.number().int(),
      segment: z.object({ id: IdSchema, name: z.string() }).nullable(),
      rolloutPercent: z.number().int(),
      value: z.unknown(),
      startsAt: z.iso.datetime().nullable(),
      endsAt: z.iso.datetime().nullable(),
      enabled: z.boolean(),
      /** True right now (enabled and inside its time window). */
      active: z.boolean(),
    }),
  ),
  /** A running experiment that overrides this key, if any. Experiments win over rules. */
  overriddenBy: z.object({ id: IdSchema, name: z.string() }).nullable(),
  updatedAt: z.iso.datetime(),
});
export type RemoteConfigDto = z.infer<typeof RemoteConfigSchema>;

export const RemoteConfigVersionSchema = z.object({
  version: z.number().int(),
  snapshot: z.unknown(),
  note: z.string().nullable(),
  changedBy: z.string().nullable(),
  changedAt: z.iso.datetime(),
});
export type RemoteConfigVersionDto = z.infer<typeof RemoteConfigVersionSchema>;

export const RemoteConfigParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, configId: IdSchema })
  .strict();

export const RollbackRemoteConfigRequestSchema = z
  .object({ version: z.number().int().min(1) })
  .strict();

// ───────────── SDK runtime (game server ← shipLua) ─────────────

/** POST /v1/ingest/resolve: per-player config values and experiment variants. */
export const ResolveRequestSchema = z
  .object({
    userIds: z
      .array(z.string().regex(/^[1-9][0-9]{0,19}$/))
      .min(1)
      .max(50),
    build: z.string().max(40).optional(),
  })
  .strict();

export const ResolveResultSchema = z.object({
  /** Changes whenever a config or experiment changes; the SDK re-resolves on change. */
  version: z.string(),
  refreshSeconds: z.number().int(),
  defaults: z.record(z.string(), z.unknown()),
  players: z.record(
    z.string(),
    z.object({
      configs: z.record(z.string(), z.unknown()),
      /** experiment key → variant key, only for experiments the player is enrolled in. */
      experiments: z.record(z.string(), z.string()),
    }),
  ),
});
export type ResolveResultDto = z.infer<typeof ResolveResultSchema>;
