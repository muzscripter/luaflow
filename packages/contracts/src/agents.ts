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
  /** Set when a ShipLua agent proposed it; null for drafts from an MCP tool. */
  agentRunId: IdSchema.nullable(),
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

// ───────────── Agents (server-side runs) ─────────────

/**
 * What an agent may read. These are the MCP read tools, so a person can reason about an agent the
 * same way as about Claude Code with a token. Proposing is a separate switch, never a "read".
 */
export const AGENT_READ_TOOLS = [
  {
    name: 'get_briefing',
    label: 'Studio briefing',
    detail: 'Overdue and blocked tasks, open critical findings, upcoming releases.',
  },
  { name: 'list_tasks', label: 'Tasks', detail: 'Titles, status, assignee, due dates and labels.' },
  { name: 'get_task', label: 'Task details', detail: 'Descriptions, comments and blockers.' },
  { name: 'list_releases', label: 'Releases', detail: 'Target dates, readiness and risk.' },
  {
    name: 'get_release',
    label: 'Release details',
    detail: 'The tasks in a release and what blocks it.',
  },
  {
    name: 'list_experiences',
    label: 'Experiences',
    detail: 'Your Roblox experiences and their open finding counts.',
  },
  {
    name: 'list_findings',
    label: 'Guardian findings',
    detail: 'Script audit findings with severity, file, line and suggested fix.',
  },
] as const;
export type AgentReadTool = (typeof AGENT_READ_TOOLS)[number]['name'];
export const AGENT_READ_TOOL_NAMES = AGENT_READ_TOOLS.map((tool) => tool.name) as [
  AgentReadTool,
  ...AgentReadTool[],
];
/** The one tool that changes anything, and only by adding a draft for a person to accept. */
export const AGENT_PROPOSE_TOOL = 'draft_task';

export const AgentTemplateSchema = z.enum([
  'STUDIO_WATCHER',
  'RELEASE_GUARD',
  'AUDIT_ON_UPLOAD',
  'CUSTOM',
]);
export type AgentTemplateDto = z.infer<typeof AgentTemplateSchema>;

export const AgentScheduleSchema = z.enum(['NONE', 'HOURLY', 'DAILY', 'WEEKLY']);
export type AgentScheduleDto = z.infer<typeof AgentScheduleSchema>;

export const AgentTriggerSchema = z.enum(['MANUAL', 'SCHEDULE', 'AUDIT_UPLOAD', 'QUESTION']);
export type AgentTriggerDto = z.infer<typeof AgentTriggerSchema>;

export const AgentStepKindSchema = z.enum(['MODEL', 'TOOL', 'PROPOSAL']);
export type AgentStepKindDto = z.infer<typeof AgentStepKindSchema>;

export const ToolDecisionSchema = z.enum(['ALLOWED', 'DENIED']);
export type ToolDecisionDto = z.infer<typeof ToolDecisionSchema>;

export const AgentConfidenceSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type AgentConfidenceDto = z.infer<typeof AgentConfidenceSchema>;

export const AgentRunStatusSchema = z.enum([
  'QUEUED',
  'RUNNING',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
]);
export type AgentRunStatusDto = z.infer<typeof AgentRunStatusSchema>;

export const AgentNameSchema = z
  .string()
  .trim()
  .min(1, 'Name the agent')
  .max(100)
  .regex(/^[^\p{Cc}]+$/u, 'Name contains invalid characters');

export const AgentInstructionsSchema = z.string().trim().max(2000);

export const AgentReadsSchema = z
  .array(z.enum(AGENT_READ_TOOL_NAMES))
  .min(1, 'Pick at least one thing it may read')
  .max(AGENT_READ_TOOLS.length)
  .refine((reads) => new Set(reads).size === reads.length, 'Each tool once');

export const CreateAgentRequestSchema = z
  .object({
    name: AgentNameSchema,
    template: AgentTemplateSchema,
    /** Limits the agent to one experience. Null means the whole studio. */
    projectId: IdSchema.nullable().optional(),
    instructions: AgentInstructionsSchema,
    reads: AgentReadsSchema,
    canPropose: z.boolean(),
    schedule: AgentScheduleSchema,
    enabled: z.boolean().optional(),
  })
  .strict();
export type CreateAgentRequest = z.infer<typeof CreateAgentRequestSchema>;

export const UpdateAgentRequestSchema = CreateAgentRequestSchema.partial()
  .omit({ template: true })
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, 'Nothing to change');
export type UpdateAgentRequest = z.infer<typeof UpdateAgentRequestSchema>;

/** The last run, enough for a list row. */
export const AgentRunBriefSchema = z.object({
  id: IdSchema,
  status: AgentRunStatusSchema,
  headline: z.string().nullable(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
});
export type AgentRunBriefDto = z.infer<typeof AgentRunBriefSchema>;

export const AgentSchema = z.object({
  id: IdSchema,
  name: z.string(),
  template: AgentTemplateSchema,
  project: z.object({ id: IdSchema, name: z.string() }).nullable(),
  instructions: z.string(),
  reads: z.array(z.enum(AGENT_READ_TOOL_NAMES)),
  canPropose: z.boolean(),
  schedule: AgentScheduleSchema,
  enabled: z.boolean(),
  createdBy: z.object({ id: IdSchema, displayName: z.string() }),
  lastRun: AgentRunBriefSchema.nullable(),
  /** Proposals from this agent still waiting for a person. */
  pendingProposals: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AgentDto = z.infer<typeof AgentSchema>;

export const AgentListSchema = z.object({ items: z.array(AgentSchema) });
export type AgentListDto = z.infer<typeof AgentListSchema>;

export const AgentRunStepSchema = z.object({
  index: z.number().int(),
  kind: AgentStepKindSchema,
  toolName: z.string().nullable(),
  decision: ToolDecisionSchema.nullable(),
  /** Ids and counts only, never prompt text. */
  inputSummary: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).nullable(),
  outputSummary: z.string().nullable(),
  isError: z.boolean(),
  durationMs: z.number().int().nullable(),
  createdAt: z.iso.datetime(),
});
export type AgentRunStepDto = z.infer<typeof AgentRunStepSchema>;

export const AgentRunSchema = z.object({
  id: IdSchema,
  agent: z.object({ id: IdSchema, name: z.string() }).nullable(),
  project: z.object({ id: IdSchema, name: z.string() }).nullable(),
  trigger: AgentTriggerSchema,
  question: z.string().nullable(),
  status: AgentRunStatusSchema,
  headline: z.string().nullable(),
  conclusion: z.string().nullable(),
  /** Work the agent wanted to propose but could not; a person decides. */
  nextProposals: z.array(z.string()),
  confidence: AgentConfidenceSchema.nullable(),
  model: z.string().nullable(),
  isMock: z.boolean(),
  inputTokens: z.number().int().nullable(),
  outputTokens: z.number().int().nullable(),
  toolCalls: z.number().int(),
  proposals: z.number().int(),
  errorMessage: z.string().nullable(),
  /** The member the agent acts for; every read is checked against their role. */
  actor: z.object({ id: IdSchema, displayName: z.string() }),
  createdAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
});
export type AgentRunDto = z.infer<typeof AgentRunSchema>;

export const AgentRunDetailSchema = AgentRunSchema.extend({
  steps: z.array(AgentRunStepSchema),
  drafts: z.array(TaskDraftSchema),
});
export type AgentRunDetailDto = z.infer<typeof AgentRunDetailSchema>;

export const AgentRunListSchema = z.object({ items: z.array(AgentRunSchema) });
export type AgentRunListDto = z.infer<typeof AgentRunListSchema>;

export const AgentRunListQuerySchema = z
  .object({
    agentId: IdSchema.optional(),
    status: AgentRunStatusSchema.optional(),
    projectId: IdSchema.optional(),
  })
  .strict();
export type AgentRunListQuery = z.infer<typeof AgentRunListQuerySchema>;

/** "Ask your studio": one question answered by a run with every read tool, no proposals. */
export const AskStudioRequestSchema = z
  .object({
    question: z.string().trim().min(3, 'Ask a fuller question').max(1000),
    projectId: IdSchema.optional(),
  })
  .strict();
export type AskStudioRequest = z.infer<typeof AskStudioRequestSchema>;

export const AgentParamsSchema = z.object({ orgId: IdSchema, agentId: IdSchema }).strict();
export const AgentRunParamsSchema = z.object({ orgId: IdSchema, runId: IdSchema }).strict();
