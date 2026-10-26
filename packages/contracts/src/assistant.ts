import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── Game profile ─────────────

export const UpdateCadenceSchema = z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY', 'IRREGULAR']);
export type UpdateCadenceDto = z.infer<typeof UpdateCadenceSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable();

export const GameProfileInputSchema = z
  .object({
    genre: optionalText(100),
    audience: optionalText(300),
    coreLoop: optionalText(1000),
    goals: optionalText(1000),
    monetizationNotes: optionalText(1000),
    updateCadence: UpdateCadenceSchema.nullable(),
    nextUpdateAt: z.iso.date().nullable(),
  })
  .strict();
export type GameProfileInput = z.infer<typeof GameProfileInputSchema>;

export const GameProfileDtoSchema = z.object({
  projectId: IdSchema,
  genre: z.string().nullable(),
  audience: z.string().nullable(),
  coreLoop: z.string().nullable(),
  goals: z.string().nullable(),
  monetizationNotes: z.string().nullable(),
  updateCadence: UpdateCadenceSchema.nullable(),
  nextUpdateAt: z.iso.date().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type GameProfileDto = z.infer<typeof GameProfileDtoSchema>;

// ───────────── Assistant settings ─────────────

export const AssistantSettingsInputSchema = z
  .object({
    enabled: z.boolean(),
    shareFeedback: z.boolean(),
    shareAuditFacts: z.boolean(),
    monthlyRunLimit: z.number().int().min(0).max(10_000),
    playerNoteStyle: optionalText(300),
  })
  .strict();
export type AssistantSettingsInput = z.infer<typeof AssistantSettingsInputSchema>;

export const AssistantSettingsDtoSchema = AssistantSettingsInputSchema.extend({
  playerNoteStyle: z.string().nullable(),
  /** Runs started this calendar month (UTC). */
  runsThisMonth: z.number().int(),
  /** What this server can do: "off" means no model is configured. */
  provider: z.enum(['anthropic', 'mock', 'off']),
  model: z.string().nullable(),
});
export type AssistantSettingsDto = z.infer<typeof AssistantSettingsDtoSchema>;

// ───────────── Player feedback ─────────────

export const FeedbackSourceSchema = z.enum([
  'DISCORD',
  'ROBLOX',
  'SURVEY',
  'SOCIAL',
  'PLAYTEST',
  'OTHER',
]);
export type FeedbackSourceDto = z.infer<typeof FeedbackSourceSchema>;

export const FeedbackImportSchema = z
  .object({
    source: FeedbackSourceSchema,
    /** One entry per item. The web app splits pasted text and CSV files before sending. */
    items: z
      .array(
        z
          .object({
            body: z.string().trim().min(3).max(2000),
            receivedOn: z.iso.date().nullable().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
export type FeedbackImport = z.infer<typeof FeedbackImportSchema>;

export const FeedbackItemDtoSchema = z.object({
  id: IdSchema,
  source: FeedbackSourceSchema,
  body: z.string(),
  receivedOn: z.iso.date().nullable(),
  createdAt: z.iso.datetime(),
});
export type FeedbackItemDto = z.infer<typeof FeedbackItemDtoSchema>;

export const FeedbackImportResultSchema = z.object({
  added: z.number().int(),
  duplicates: z.number().int(),
});
export type FeedbackImportResult = z.infer<typeof FeedbackImportResultSchema>;

export const FeedbackParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, feedbackId: IdSchema })
  .strict();

// ───────────── Assistant runs ─────────────

export const AssistantTaskSchema = z.enum([
  'UPDATE_PLAN',
  'FEEDBACK_THEMES',
  'MONETIZATION_REVIEW',
  'RETENTION_IDEAS',
  'PLAYER_NOTES',
  'QUESTION',
]);
export type AssistantTaskDto = z.infer<typeof AssistantTaskSchema>;

export const StartAssistantRunSchema = z
  .object({
    task: AssistantTaskSchema,
    question: z.string().trim().min(3).max(1000).optional(),
  })
  .strict()
  .refine((value) => value.task !== 'QUESTION' || value.question !== undefined, {
    message: 'Write a question.',
    path: ['question'],
  });
export type StartAssistantRun = z.infer<typeof StartAssistantRunSchema>;

export const EvidenceRefSchema = z.object({
  kind: z.enum(['profile', 'feedback', 'finding', 'audit', 'previous_plan']),
  /** Feedback or finding id when the kind has one. */
  id: z.string().nullable(),
  label: z.string(),
});
export type EvidenceRefDto = z.infer<typeof EvidenceRefSchema>;

export const PlanItemSchema = z.object({
  title: z.string(),
  detail: z.string(),
  why: z.string(),
  effort: z.enum(['small', 'medium', 'large']).nullable(),
  impact: z.enum(['low', 'medium', 'high']).nullable(),
  evidence: z.array(EvidenceRefSchema),
});
export type PlanItemDto = z.infer<typeof PlanItemSchema>;

export const PlanOutputSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  sections: z.array(z.object({ heading: z.string(), items: z.array(PlanItemSchema) })),
  /** Ready-to-post text for players, for update notes. */
  playerMessage: z.string().nullable(),
  /** What the assistant would need to answer better, said plainly instead of guessed. */
  dataGaps: z.array(z.string()),
});
export type PlanOutputDto = z.infer<typeof PlanOutputSchema>;

export const AssistantRunDtoSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  task: AssistantTaskSchema,
  question: z.string().nullable(),
  status: z.enum(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED']),
  inputSummary: z
    .object({
      feedbackItems: z.number().int(),
      openFindings: z.number().int(),
      hasProfile: z.boolean(),
      hasAudit: z.boolean(),
      previousPlans: z.number().int(),
    })
    .nullable(),
  output: PlanOutputSchema.nullable(),
  model: z.string().nullable(),
  isMock: z.boolean(),
  rating: z.union([z.literal(1), z.literal(-1)]).nullable(),
  errorMessage: z.string().nullable(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
});
export type AssistantRunDto = z.infer<typeof AssistantRunDtoSchema>;

export const AssistantRunParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, runId: IdSchema })
  .strict();

export const RateAssistantRunSchema = z
  .object({ rating: z.union([z.literal(1), z.literal(-1)]).nullable() })
  .strict();
