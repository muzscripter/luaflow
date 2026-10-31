import { z } from 'zod';
import { TaskDraftSchema } from './agents.js';

/**
 * One proposal in the Approvals inbox. `requires` lists the policy actions a person needs to
 * approve it; `risk` is the highest policy risk of what approving would do (never "read": a
 * proposal always changes something).
 */
export const ApprovalItemSchema = z.object({
  draft: TaskDraftSchema,
  requires: z.array(z.string()),
  risk: z.enum(['write', 'approval']),
});
export type ApprovalItemDto = z.infer<typeof ApprovalItemSchema>;

export const ApprovalsSchema = z.object({
  /** Proposals waiting for a person, newest first. */
  awaiting: z.array(ApprovalItemSchema),
  /** Proposals a person approved or rejected in the last 30 days, newest first. */
  done: z.array(ApprovalItemSchema),
});
export type ApprovalsDto = z.infer<typeof ApprovalsSchema>;

/** One audit log row about a proposal, without IPs, request ids or raw metadata. */
export const ApprovalTrailEntrySchema = z.object({
  id: z.string(),
  event: z.enum(['proposed', 'approved', 'rejected']),
  /** The member the row names: who proposed (through a tool) or who decided. */
  actor: z.string(),
  /** How it happened: through a shipLua agent, an AI tool's token, or the member's "always allow". */
  via: z.enum(['agent', 'mcp', 'always_allow']).nullable(),
  at: z.iso.datetime(),
});
export type ApprovalTrailEntryDto = z.infer<typeof ApprovalTrailEntrySchema>;

export const ApprovalTrailSchema = z.object({ items: z.array(ApprovalTrailEntrySchema) });
export type ApprovalTrailDto = z.infer<typeof ApprovalTrailSchema>;
