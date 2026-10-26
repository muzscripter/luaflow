import { z } from 'zod';
import { IdSchema } from './common.js';

/**
 * AI script review: after a Guardian check, the riskiest scripts are read by the configured
 * model against a fixed list of checks. Its findings are suggestions to verify, kept apart from
 * Guardian's deterministic findings, and every one points at a line that exists in the upload.
 */

export const AiReviewCategorySchema = z.enum([
  'security',
  'data',
  'monetization',
  'network',
  'memory',
  'stability',
  'performance',
]);
export type AiReviewCategory = z.infer<typeof AiReviewCategorySchema>;

export const AiReviewFindingSchema = z.object({
  /** Id of the check from the review list, e.g. "security.trusts-client-values". */
  check: z.string(),
  category: AiReviewCategorySchema,
  severity: z.enum(['critical', 'high', 'medium', 'low']),
  confidence: z.enum(['high', 'medium', 'low']),
  title: z.string(),
  scriptPath: z.string(),
  line: z.number().int().positive(),
  explanation: z.string(),
  fix: z.string(),
  /** The cited lines, copied from the upload by LuaFlow (never written by the model). */
  excerpt: z.object({ startLine: z.number().int(), lines: z.array(z.string()) }),
});
export type AiReviewFindingDto = z.infer<typeof AiReviewFindingSchema>;

export const AiReviewDtoSchema = z.object({
  id: IdSchema,
  auditRunId: IdSchema,
  status: z.enum(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED']),
  /** Written by the demo stand-in, not a real model. */
  isMock: z.boolean(),
  model: z.string().nullable(),
  scriptCount: z.number().int(),
  /** Scripts left out because the review has a size budget. */
  scriptsSkipped: z.number().int(),
  summary: z.string().nullable(),
  findings: z.array(AiReviewFindingSchema),
  /** Model output that pointed at lines or scripts not in the upload, dropped unseen. */
  droppedCount: z.number().int(),
  errorMessage: z.string().nullable(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
});
export type AiReviewDto = z.infer<typeof AiReviewDtoSchema>;

export const AiReviewOverviewSchema = z.object({
  /** False when no AI provider is configured on this server. */
  available: z.boolean(),
  review: AiReviewDtoSchema.nullable(),
});
export type AiReviewOverviewDto = z.infer<typeof AiReviewOverviewSchema>;

export const AiReviewCheckSchema = z.object({
  id: z.string(),
  category: AiReviewCategorySchema,
  title: z.string(),
  lookFor: z.string(),
});
export type AiReviewCheckDto = z.infer<typeof AiReviewCheckSchema>;
