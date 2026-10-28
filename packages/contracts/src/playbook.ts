import { z } from 'zod';
import { IdSchema } from './common.js';
import { HealthAvailabilitySchema } from './health.js';
import { InsightMetricIdSchema, InsightMetricSchema } from './insights.js';

// ───────────── Game design playbook ─────────────

export const PlaybookAnswerValueSchema = z.enum(['YES', 'NO', 'NOT_A_FIT']);
export type PlaybookAnswerValueDto = z.infer<typeof PlaybookAnswerValueSchema>;

/** Ids come from @luaflow/playbook; the service refuses ids it does not know. */
export const PlaybookItemIdSchema = z
  .string()
  .regex(/^[a-z0-9-]{1,40}$/, 'Unknown playbook question');

/** Answer one question about the game; null clears the answer. */
export const SetPlaybookAnswerRequestSchema = z
  .object({ itemId: PlaybookItemIdSchema, answer: PlaybookAnswerValueSchema.nullable() })
  .strict();
export type SetPlaybookAnswerRequest = z.infer<typeof SetPlaybookAnswerRequestSchema>;

/** An answer suggested from the place's code (PLACE) or by the AI (AI); a member accepts it. */
export const PlaybookSuggestionSchema = z.object({
  itemId: z.string(),
  answer: PlaybookAnswerValueSchema,
  evidence: z.string(),
  source: z.enum(['PLACE', 'AI']),
  createdAt: z.string().datetime().nullable(),
});
export type PlaybookSuggestionDto = z.infer<typeof PlaybookSuggestionSchema>;

export const MAX_PLAYBOOK_SUGGESTIONS = 25;

/** What the AI suggests for questions it has evidence for; each waits for a member. */
export const SuggestPlaybookAnswersSchema = z
  .object({
    answers: z
      .array(
        z
          .object({
            itemId: PlaybookItemIdSchema,
            answer: PlaybookAnswerValueSchema,
            evidence: z.string().trim().min(3).max(300),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_PLAYBOOK_SUGGESTIONS),
  })
  .strict();
export type SuggestPlaybookAnswers = z.infer<typeof SuggestPlaybookAnswersSchema>;

export const PlaybookItemParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, itemId: PlaybookItemIdSchema })
  .strict();

export const PlaybookStageSchema = z.enum(['collect_data', 'day1', 'day7', 'pricing', 'community']);

export const PlaybookCheckSchema = z.object({
  project: z.object({ id: IdSchema, name: z.string() }),
  availability: HealthAvailabilitySchema,
  /** True when any number is demo data. */
  isMock: z.boolean(),
  stage: PlaybookStageSchema,
  stageText: z.string(),
  measured: z.array(
    z.object({
      ref: z.string(),
      metric: InsightMetricIdSchema,
      label: z.string(),
      value: z.number(),
      unit: InsightMetricSchema.shape.unit,
      band: z.enum(['below', 'good', 'great', 'excellent']).nullable(),
      bar: z.object({ value: z.number(), source: z.enum(['benchmark', 'playbook']) }).nullable(),
      weak: z.boolean().nullable(),
    }),
  ),
  ideas: z.array(
    z.object({
      entry: z.string(),
      title: z.string(),
      topic: z.string(),
      because: z.string(),
      item: z.string().nullable(),
    }),
  ),
  answers: z.record(z.string(), PlaybookAnswerValueSchema),
  /** Suggested answers for unanswered questions; they count only once a member accepts them. */
  suggestions: z.array(PlaybookSuggestionSchema),
  /** When shipLua last read the place's scripts (plugin scan or upload), if ever. */
  placeScannedAt: z.string().datetime().nullable(),
  unanswered: z.array(z.string()),
  have: z.array(z.string()),
  skipped: z.number().int(),
  /** Said wherever the check is shown. */
  note: z.string(),
});
export type PlaybookCheckDto = z.infer<typeof PlaybookCheckSchema>;
