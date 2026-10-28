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

export const RateAnswerRequestSchema = z
  .object({
    rating: z.union([z.literal(1), z.literal(-1)]).nullable(),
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
