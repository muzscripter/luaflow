import { z } from 'zod';
import { IdSchema } from './common.js';
import { TaskPrioritySchema, TaskTitleSchema } from './work.js';

// ───────────── Agent tokens (MCP) ─────────────

/** READ lets a tool read the workspace; DRAFT also lets it propose tasks for a person to accept. */
export const AgentTokenScopeSchema = z.enum(['READ', 'DRAFT']);
export type AgentTokenScopeDto = z.infer<typeof AgentTokenScopeSchema>;

export const CreateAgentTokenRequestSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(1, 'Name the tool, for example "Claude Code on my laptop"')
      .max(100)
      .regex(/^[^\p{Cc}]+$/u, 'Name contains invalid characters'),
    scope: AgentTokenScopeSchema,
  })
  .strict();
export type CreateAgentTokenRequest = z.infer<typeof CreateAgentTokenRequestSchema>;

export const AgentTokenSchema = z.object({
  id: IdSchema,
  label: z.string(),
  scope: AgentTokenScopeSchema,
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime(),
});
export type AgentTokenDto = z.infer<typeof AgentTokenSchema>;

/** Returned once, at creation. The secret is never shown again. */
export const AgentTokenCreatedSchema = z.object({
  token: AgentTokenSchema,
  secret: z.string(),
  mcpUrl: z.url(),
});
export type AgentTokenCreatedDto = z.infer<typeof AgentTokenCreatedSchema>;

export const AgentTokenListSchema = z.object({
  items: z.array(AgentTokenSchema),
  mcpUrl: z.url(),
});
export type AgentTokenListDto = z.infer<typeof AgentTokenListSchema>;

// ───────────── Task drafts ─────────────

export const TaskDraftStatusSchema = z.enum(['PENDING', 'ACCEPTED', 'DISMISSED']);
export type TaskDraftStatusDto = z.infer<typeof TaskDraftStatusSchema>;

/** What an AI tool may propose. Ids are checked against the studio before the draft is saved. */
export const CreateTaskDraftSchema = z
  .object({
    title: TaskTitleSchema,
    description: z.string().trim().max(10_000).optional(),
    priority: TaskPrioritySchema.optional(),
    projectId: IdSchema.optional(),
    releaseId: IdSchema.optional(),
    findingId: IdSchema.optional(),
  })
  .strict();
export type CreateTaskDraft = z.infer<typeof CreateTaskDraftSchema>;

export const TaskDraftSchema = z.object({
  id: IdSchema,
  title: z.string(),
  description: z.string().nullable(),
  priority: TaskPrioritySchema,
  project: z.object({ id: IdSchema, name: z.string() }).nullable(),
  release: z.object({ id: IdSchema, name: z.string() }).nullable(),
  findingId: IdSchema.nullable(),
  source: z.string(),
  status: TaskDraftStatusSchema,
  proposedBy: z.object({ id: IdSchema, displayName: z.string() }),
  taskNumber: z.number().int().nullable(),
  createdAt: z.iso.datetime(),
});
export type TaskDraftDto = z.infer<typeof TaskDraftSchema>;

export const TaskDraftListSchema = z.object({ items: z.array(TaskDraftSchema) });
export type TaskDraftListDto = z.infer<typeof TaskDraftListSchema>;

/** A person may tidy the draft while accepting it. */
export const AcceptTaskDraftRequestSchema = z
  .object({
    title: TaskTitleSchema.optional(),
    priority: TaskPrioritySchema.optional(),
  })
  .strict();
export type AcceptTaskDraftRequest = z.infer<typeof AcceptTaskDraftRequestSchema>;
