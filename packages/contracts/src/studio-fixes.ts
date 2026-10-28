import { z } from 'zod';
import { IdSchema } from './common.js';

/**
 * AI fix suggestions in Studio: a person picks a crash or metric drop shipLua already measured,
 * the plugin sends the open place's scripts, and the model proposes small edits tied to that
 * problem. Nothing changes in the place until the person applies an edit in Studio.
 */

/** A crash or metric drop worth a fix, from stored health checks or release comparisons. */
export const FixSignalSchema = z.object({
  /** "health:<reportId>:<check>" or "release:<releaseId>:<metric>". */
  id: z.string(),
  source: z.enum(['health', 'release']),
  /** Which kind of code the fix looks at first. */
  focus: z.enum(['client_crash', 'server_memory', 'frame_rate', 'engagement', 'monetization']),
  severity: z.enum(['high', 'medium', 'low']),
  title: z.string(),
  detail: z.string(),
  isMock: z.boolean(),
});
export type FixSignalDto = z.infer<typeof FixSignalSchema>;
export type FixFocus = FixSignalDto['focus'];

export const FixProposalSchema = z.object({
  index: z.number().int().nonnegative(),
  title: z.string(),
  /** How the edit relates to the signal, in plain words. A guess, never proof. */
  why: z.string(),
  confidence: z.enum(['high', 'medium', 'low']),
  scriptPath: z.string(),
  line: z.number().int().positive(),
  /** Exact text to replace; it occurs once in the script as sent. */
  find: z.string(),
  replace: z.string(),
  decision: z.enum(['pending', 'applied', 'dismissed']),
  decidedAt: z.iso.datetime().nullable(),
});
export type FixProposalDto = z.infer<typeof FixProposalSchema>;

export const FixSuggestionSchema = z.object({
  id: IdSchema,
  status: z.enum(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED']),
  isMock: z.boolean(),
  model: z.string().nullable(),
  signal: FixSignalSchema,
  scriptCount: z.number().int(),
  summary: z.string().nullable(),
  proposals: z.array(FixProposalSchema),
  droppedCount: z.number().int(),
  errorMessage: z.string().nullable(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
});
export type FixSuggestionDto = z.infer<typeof FixSuggestionSchema>;

export const StudioFixQuerySchema = z.object({ signalId: z.string().min(3).max(200) }).strict();
export type StudioFixQuery = z.infer<typeof StudioFixQuerySchema>;

export const StudioFixParamsSchema = z.object({ fixId: IdSchema }).strict();

export const StudioFixDecisionParamsSchema = z
  .object({ fixId: IdSchema, index: z.coerce.number().int().min(0).max(19) })
  .strict();

/** Recorded after the person applied or dismissed an edit in Studio. */
export const StudioFixDecisionSchema = z
  .object({ decision: z.enum(['applied', 'dismissed']) })
  .strict();
export type StudioFixDecision = z.infer<typeof StudioFixDecisionSchema>;
