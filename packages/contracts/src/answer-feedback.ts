import { z } from 'zod';
import { IdSchema } from './common.js';

/** One tool call as stored with answer feedback for admin review. */
export const AnswerFeedbackToolCallSchema = z
  .object({
    name: z.string(),
    decision: z.string().nullable(),
    inputSummary: z.record(z.string(), z.unknown()).nullable(),
    outputSummary: z.string().nullable(),
    isError: z.boolean(),
  })
  .strict();
export type AnswerFeedbackToolCallDto = z.infer<typeof AnswerFeedbackToolCallSchema>;

/**
 * Snapshot kept with a thumbs rating: the member's prompt, the answer, and tool-call summaries.
 * Never includes the system prompt or provider secrets.
 */
export const AnswerFeedbackTranscriptSchema = z
  .object({
    prompt: z.string(),
    response: z.string(),
    toolCalls: z.array(AnswerFeedbackToolCallSchema),
  })
  .strict();
export type AnswerFeedbackTranscriptDto = z.infer<typeof AnswerFeedbackTranscriptSchema>;

/** The four chips a thumbs-down offers ("What was wrong?"). They feed the AI-quality evals. */
export const ANSWER_DOWN_REASONS = [
  'wrong_game',
  'too_long',
  'wrong_numbers',
  'not_useful',
] as const;
export const AnswerDownReasonSchema = z.enum(ANSWER_DOWN_REASONS);
export type AnswerDownReason = z.infer<typeof AnswerDownReasonSchema>;
export const ANSWER_DOWN_REASON_LABELS: Record<AnswerDownReason, string> = {
  wrong_game: 'Doesn’t fit my game',
  too_long: 'Too long',
  wrong_numbers: 'Wrong numbers',
  not_useful: 'Not useful',
};

export const RateAnswerRequestSchema = z
  .object({
    rating: z.union([z.literal(1), z.literal(-1)]).nullable(),
    /** Only with a thumbs-down. */
    reason: AnswerDownReasonSchema.nullable().optional(),
    comment: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();
export type RateAnswerRequest = z.infer<typeof RateAnswerRequestSchema>;

export const AnswerFeedbackSchema = z.object({
  id: IdSchema,
  runId: IdSchema,
  conversationId: IdSchema.nullable(),
  messageId: IdSchema.nullable(),
  rating: z.union([z.literal(1), z.literal(-1)]),
  reason: AnswerDownReasonSchema.nullable(),
  comment: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AnswerFeedbackDto = z.infer<typeof AnswerFeedbackSchema>;

/** What platform admin sees when reviewing rated answers. */
export const AdminAnswerFeedbackSchema = z.object({
  id: IdSchema,
  studio: z.string(),
  orgId: IdSchema,
  runId: IdSchema,
  conversationId: IdSchema.nullable(),
  rating: z.union([z.literal(1), z.literal(-1)]),
  reason: AnswerDownReasonSchema.nullable(),
  comment: z.string().nullable(),
  model: z.string().nullable(),
  member: z.string(),
  transcript: AnswerFeedbackTranscriptSchema,
  createdAt: z.iso.datetime(),
});
export type AdminAnswerFeedbackDto = z.infer<typeof AdminAnswerFeedbackSchema>;

export const AdminAnswerFeedbackQuerySchema = z
  .object({
    rating: z.enum(['up', 'down', 'all']).default('all'),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type AdminAnswerFeedbackQuery = z.infer<typeof AdminAnswerFeedbackQuerySchema>;
