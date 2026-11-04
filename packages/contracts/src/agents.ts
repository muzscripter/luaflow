import { z } from 'zod';
import { IdSchema } from './common.js';
import {
  CalendarDateSchema,
  TaskPrioritySchema,
  TaskStatusSchema,
  TaskTitleSchema,
} from './work.js';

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

/** Revoked and expired tokens stay listed for a while so the page can say what to remove where. */
export const AgentTokenStatusSchema = z.enum(['ACTIVE', 'REVOKED', 'EXPIRED']);
export type AgentTokenStatusDto = z.infer<typeof AgentTokenStatusSchema>;

export const AgentTokenSchema = z.object({
  id: IdSchema,
  label: z.string(),
  scope: AgentTokenScopeSchema,
  status: AgentTokenStatusSchema,
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable(),
  /** Last call that sent this token after it stopped working: the client still holds it. */
  lastRejectedAt: z.iso.datetime().nullable(),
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

/** A new task, changes to one task, or a whole release or event with its tasks. */
export const TaskDraftKindSchema = z.enum([
  'TASK',
  'TASK_UPDATE',
  'RELEASE_PLAN',
  'EVENT_PLAN',
  'WORK_PLAN',
]);
export type TaskDraftKindDto = z.infer<typeof TaskDraftKindSchema>;

/** What a proposed task update may change. Titles and descriptions stay with people. */
export const TaskChangesSchema = z
  .object({
    status: TaskStatusSchema.optional(),
    priority: TaskPrioritySchema.optional(),
    assigneeId: IdSchema.nullable().optional(),
    dueDate: CalendarDateSchema.nullable().optional(),
    releaseId: IdSchema.nullable().optional(),
    eventId: IdSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Propose at least one change');
export type TaskChanges = z.infer<typeof TaskChangesSchema>;

export const ProposeTaskUpdateSchema = z
  .object({
    taskId: IdSchema,
    changes: TaskChangesSchema,
    /** Why, in a sentence the person deciding will read. */
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export type ProposeTaskUpdate = z.infer<typeof ProposeTaskUpdateSchema>;

/** How big a plan step is, so a person can see the scope before accepting it. */
export const PlanSizeSchema = z.enum(['SMALL', 'MEDIUM', 'LARGE']);
export type PlanSize = z.infer<typeof PlanSizeSchema>;

/** What kind of work a step of a game update is, so a plan reads like patch notes. */
export const UpdateCategorySchema = z.enum([
  'CONTENT',
  'FEATURE',
  'QOL',
  'SETTINGS',
  'BALANCE',
  'FIX',
  'CODES',
  'EVENT',
  'PROMOTION',
]);
export type UpdateCategory = z.infer<typeof UpdateCategorySchema>;

/** One task (a step) inside a plan. */
export const PlanTaskSchema = z
  .object({
    title: TaskTitleSchema,
    description: z.string().trim().max(2000).optional(),
    priority: TaskPrioritySchema.optional(),
    dueDate: CalendarDateSchema.optional(),
    assigneeId: IdSchema.optional(),
    /** SMALL is up to half a day, MEDIUM one or two days, LARGE three days or more. */
    size: PlanSizeSchema.optional(),
    /** Earlier steps this one waits for, by step number (1 is the first task). */
    dependsOn: z.array(z.number().int().min(1).max(20)).max(5).optional(),
    /** For game updates: new content, a feature, quality of life, settings, codes and so on. */
    category: UpdateCategorySchema.optional(),
  })
  .strict();
export type PlanTask = z.infer<typeof PlanTaskSchema>;

/**
 * A doc a plan offers to write with it, usually the update spec. It is saved to the Library only
 * when a person accepts the plan and keeps the doc.
 */
export const PlanDocSchema = z
  .object({
    kind: z.enum(['SPEC', 'PLAN', 'REPORT', 'DESIGN', 'NOTES']),
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(20_000),
  })
  .strict();
export type PlanDoc = z.infer<typeof PlanDocSchema>;
const PlanDocsSchema = z.array(PlanDocSchema).max(3);

const PlanNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\p{Cc}]+$/u, 'Name contains invalid characters');

/** A redeem code to ship with an update. The reward is what the team would give, not a price. */
export const UpdateCodeSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[A-Za-z0-9_-]+$/, 'Letters, digits, - and _ only'),
    reward: z.string().trim().min(1).max(200),
  })
  .strict();

/**
 * A short event before an update goes live, so players sign up or get notified ahead (a
 * countdown, a teaser, "join the group for the code"). It ends when the update goes live.
 */
export const PreUpdateEventSchema = z
  .object({
    name: PlanNameSchema,
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    promotionPlan: z.string().trim().max(2000).optional(),
  })
  .strict()
  .refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), {
    message: 'The event must end after it starts',
    path: ['endsAt'],
  });
export type PreUpdateEvent = z.infer<typeof PreUpdateEventSchema>;

/** The game-update part of a release plan: when it goes live, why then, codes and the lead-up. */
export const UpdateDetailsSchema = z
  .object({
    /** When the update should go live, ISO 8601 with offset. */
    releaseAt: z.iso.datetime({ offset: true }),
    /** Why this time, from get_update_timing: the measured peak, or that it is a general default. */
    timingReason: z.string().trim().min(3).max(400),
    codes: z.array(UpdateCodeSchema).max(5).optional(),
    preUpdateEvent: PreUpdateEventSchema.optional(),
    /** What the plan rests on, one line each, with the metric ref or source it came from. */
    evidence: z.array(z.string().trim().min(3).max(300)).max(8).optional(),
  })
  .strict();
export type UpdateDetails = z.infer<typeof UpdateDetailsSchema>;

export const ReleasePlanSchema = z
  .object({
    name: PlanNameSchema,
    description: z.string().trim().max(5000).optional(),
    targetDate: CalendarDateSchema.optional(),
    projectId: IdSchema.optional(),
    /** What the release should achieve, in a sentence. */
    objective: z.string().trim().max(500).optional(),
    tasks: z.array(PlanTaskSchema).max(20),
    /** Present when the release is a planned game update (draft_update_plan). */
    update: UpdateDetailsSchema.optional(),
    /** Docs to save with the plan, linked to the update and its tasks. */
    docs: PlanDocsSchema.optional(),
  })
  .strict();
export type ReleasePlan = z.infer<typeof ReleasePlanSchema>;

export const EventPlanSchema = z
  .object({
    name: PlanNameSchema,
    description: z.string().trim().max(5000).optional(),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    projectId: IdSchema.optional(),
    releaseId: IdSchema.optional(),
    ownerId: IdSchema.optional(),
    promotionPlan: z.string().trim().max(5000).optional(),
    objective: z.string().trim().max(500).optional(),
    tasks: z.array(PlanTaskSchema).max(20),
    docs: PlanDocsSchema.optional(),
  })
  .strict()
  .refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), {
    message: 'The event must end after it starts',
    path: ['endsAt'],
  });
export type EventPlan = z.infer<typeof EventPlanSchema>;

/** Tasks toward one objective, added to work that already exists (an experience, release or event). */
export const WorkPlanSchema = z
  .object({
    name: PlanNameSchema,
    objective: z.string().trim().min(3).max(500),
    projectId: IdSchema.optional(),
    releaseId: IdSchema.optional(),
    eventId: IdSchema.optional(),
    tasks: z.array(PlanTaskSchema).min(1).max(20),
    docs: PlanDocsSchema.optional(),
  })
  .strict();
export type WorkPlan = z.infer<typeof WorkPlanSchema>;

export const TaskDraftPayloadSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('TASK_UPDATE'), changes: TaskChangesSchema, reason: z.string() }),
  z.object({ kind: z.literal('RELEASE_PLAN'), plan: ReleasePlanSchema }),
  z.object({ kind: z.literal('EVENT_PLAN'), plan: EventPlanSchema }),
  z.object({ kind: z.literal('WORK_PLAN'), plan: WorkPlanSchema }),
]);
export type TaskDraftPayload = z.infer<typeof TaskDraftPayloadSchema>;

/** What an AI tool may propose. Ids are checked against the studio before the draft is saved. */
export const CreateTaskDraftSchema = z
  .object({
    title: TaskTitleSchema,
    description: z.string().trim().max(10_000).optional(),
    priority: TaskPrioritySchema.optional(),
    projectId: IdSchema.optional(),
    releaseId: IdSchema.optional(),
    eventId: IdSchema.optional(),
    findingId: IdSchema.optional(),
  })
  .strict();
export type CreateTaskDraft = z.infer<typeof CreateTaskDraftSchema>;

export const TaskDraftSchema = z.object({
  id: IdSchema,
  kind: TaskDraftKindSchema,
  /** Null for a plain task draft. */
  payload: TaskDraftPayloadSchema.nullable(),
  /** The task a TASK_UPDATE would change. */
  targetTask: z
    .object({ id: IdSchema, number: z.number().int(), title: z.string(), status: TaskStatusSchema })
    .nullable(),
  event: z.object({ id: IdSchema, name: z.string() }).nullable(),
  /** Docs a plan made when accepted. */
  createdDocs: z.array(z.object({ id: IdSchema, title: z.string(), kind: z.string() })),
  /** What accepting made: the release or event of a plan. */
  created: z
    .object({ type: z.enum(['release', 'event']), id: IdSchema, name: z.string() })
    .nullable(),
  title: z.string(),
  description: z.string().nullable(),
  priority: TaskPrioritySchema,
  project: z.object({ id: IdSchema, name: z.string() }).nullable(),
  release: z.object({ id: IdSchema, name: z.string() }).nullable(),
  findingId: IdSchema.nullable(),
  source: z.string(),
  /** Set when a shipLua agent proposed it; null for drafts from an MCP tool. */
  agentRunId: IdSchema.nullable(),
  status: TaskDraftStatusSchema,
  proposedBy: z.object({ id: IdSchema, displayName: z.string() }),
  taskNumber: z.number().int().nullable(),
  /** For an accepted plan: the task each step became, in step order, with its live status. */
  createdTasks: z.array(
    z
      .object({
        id: IdSchema,
        number: z.number().int(),
        title: z.string(),
        status: TaskStatusSchema,
      })
      .nullable(),
  ),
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
    /** For a plan: the step numbers to create (1 is the first task). Leaving it out creates all. */
    steps: z.array(z.number().int().min(1).max(20)).min(1).max(20).optional(),
    /** For a plan: the docs to save, by number (1 is the first). Empty skips them all. */
    docs: z.array(z.number().int().min(1).max(3)).max(3).optional(),
    /** NONE leaves every task unassigned ("don't assign"); SUGGESTED keeps the plan's picks. */
    assign: z.enum(['SUGGESTED', 'NONE']).optional(),
    /** A person's own pick for a step, which wins over the plan's; null leaves it unassigned. */
    assignees: z
      .array(z.object({ step: z.number().int().min(1).max(20), assigneeId: IdSchema.nullable() }))
      .max(20)
      .optional(),
    /** For a plan: step titles a person reworded before accepting. */
    titles: z
      .array(z.object({ step: z.number().int().min(1).max(20), title: TaskTitleSchema }))
      .max(20)
      .optional(),
  })
  .strict();
export type AcceptTaskDraftRequest = z.infer<typeof AcceptTaskDraftRequestSchema>;

/**
 * How the AI plans for one member. Docs and assignee picks can be switched off; "always allow"
 * accepts plans the AI drafts in the member's own conversations at once, with their role.
 */
export const PlanSettingsSchema = z
  .object({
    docs: z.boolean(),
    assign: z.enum(['SUGGEST', 'NONE']),
    autoAccept: z.boolean(),
  })
  .strict();
export type PlanSettingsDto = z.infer<typeof PlanSettingsSchema>;

// ───────────── Agents (server-side runs) ─────────────

/**
 * What an agent may read. These are the MCP read tools, so a person can reason about an agent the
 * same way as about Claude Code with a token. Proposing is a separate switch, never a "read".
 */
export const AGENT_READ_TOOLS = [
  {
    name: 'get_studio',
    label: 'Studio',
    detail: 'The studio, your role in it and its experiences.',
  },
  {
    name: 'get_project_context',
    label: 'Project context',
    detail: 'Notes, upcoming releases and events, blockers and top priorities for an experience.',
  },
  {
    name: 'get_briefing',
    label: 'Studio briefing',
    detail: 'Overdue and blocked tasks, open critical findings, upcoming releases.',
  },
  { name: 'list_tasks', label: 'Tasks', detail: 'Titles, status, assignee, due dates and labels.' },
  {
    name: 'list_docs',
    label: 'Docs',
    detail: 'Specs, plans, reports and design docs in the Library.',
  },
  {
    name: 'get_doc',
    label: 'Doc text',
    detail: 'One doc in full, and the tasks that carry it out.',
  },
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
    label: 'Code review findings',
    detail: 'Script audit findings with severity, file, line and suggested fix.',
  },
  { name: 'list_events', label: 'LiveOps events', detail: 'Event dates, owners and readiness.' },
  {
    name: 'get_event',
    label: 'Event details',
    detail: 'An event with its tasks, promotion plan and deadlines.',
  },
  {
    name: 'get_game_metrics',
    label: 'Game metrics',
    detail: 'Players, retention, session length, crash rate and revenue from Roblox analytics.',
  },
  {
    name: 'get_release_impact',
    label: 'Release impact',
    detail: 'How each metric moved in the week after a release, without claiming a cause.',
  },
  {
    name: 'get_ad_readiness',
    label: 'Ad readiness',
    detail: 'What to do about ad spend, from where new players come from.',
  },
  {
    name: 'get_playbook',
    label: 'Design playbook',
    detail: 'Roblox design guidance: first minute, retention, monetization, pity and community.',
  },
  {
    name: 'search_knowledge',
    label: 'Roblox knowledge base',
    detail:
      'What a Roblox game analyst knows, with sources: why numbers move, audiences, design, monetization, rules and genres.',
  },
  {
    name: 'get_playbook_check',
    label: 'Playbook check',
    detail: 'What a game should work on next, from its numbers and the team’s checklist.',
  },
  {
    name: 'get_setup_help',
    label: 'Setup help',
    detail:
      'Real links, downloads and steps for the Studio plugin, MCP, the SDK and Roblox analytics.',
  },
  {
    name: 'query_analytics',
    label: 'Analytics queries',
    detail: 'Any catalog metric over a date range, split, filtered or compared, with its source.',
  },
  {
    name: 'get_period_summary',
    label: 'Weekly or monthly summary',
    detail:
      'DAU, revenue, ARPU/ARPPU, conversion, D1/D7/D30, sessions for a week or month, with an optional prior-period or build compare.',
  },
  {
    name: 'show_chart',
    label: 'Charts in answers',
    detail: 'A live chart of one metric, drawn in the answer and opened in Explore.',
  },
  {
    name: 'get_player_feedback',
    label: 'Player feedback',
    detail: 'What live players keep raising in the game’s own feedback, counted into themes.',
  },
  {
    name: 'compare_similar_games',
    label: 'Similar games',
    detail: 'Public numbers of similar Roblox games from Market: players, trend, likes, updates.',
  },
  {
    name: 'get_retention',
    label: 'Retention cohorts',
    detail: 'Day N retention, revenue or playtime per player by first-play day (shipLua SDK).',
  },
  {
    name: 'get_funnel',
    label: 'Funnels',
    detail: 'Conversion and drop-off through steps of SDK events.',
  },
  {
    name: 'draft_funnel',
    label: 'Draft a funnel',
    detail:
      'A funnel definition and the Luau to track it, from a description. Does not edit the game.',
  },
  {
    name: 'get_sdk_status',
    label: 'SDK setup',
    detail: 'Whether the shipLua SDK is installed and sending events. Never any key.',
  },
  {
    name: 'list_anomalies',
    label: 'Anomalies',
    detail: 'Unusual daily values shipLua detected, with their status.',
  },
  {
    name: 'list_experiments',
    label: 'Experiments',
    detail: 'A/B tests with status, variants and metrics.',
  },
  {
    name: 'get_experiment_results',
    label: 'Experiment results',
    detail: 'Per-variant results with confidence intervals, sample-ratio check and verdict.',
  },
  {
    name: 'plan_experiment',
    label: 'Experiment sizing',
    detail: 'Players and days an A/B test needs, from recent traffic.',
  },
  {
    name: 'diagnose_game',
    label: 'Game diagnosis',
    detail:
      'Answers a why question with the math: numbers against their bars, outside causes and sized next steps.',
  },
  {
    name: 'get_experiment_ideas',
    label: 'Experiment ideas',
    detail: 'A/B tests drawn from playbook ideas that fit the game, with run times.',
  },
  {
    name: 'get_new_player_paths',
    label: 'New players’ first 10 minutes',
    detail: 'How real new players play their first 10 minutes, step by step, and where they stop.',
  },
  {
    name: 'get_update_timing',
    label: 'Update timing',
    detail: 'When players are on, by hour and weekday, the main countries and platforms.',
  },
] as const;
export type AgentReadTool = (typeof AGENT_READ_TOOLS)[number]['name'];
export const AGENT_READ_TOOL_NAMES = AGENT_READ_TOOLS.map((tool) => tool.name) as [
  AgentReadTool,
  ...AgentReadTool[],
];
/** The one tool that changes anything, and only by adding a draft for a person to accept. */
export const AGENT_PROPOSE_TOOL = 'draft_task';
/** Every proposing tool. Each only adds a draft; a person accepts it before anything changes. */
export const AGENT_PROPOSE_TOOLS = [
  'draft_task',
  'propose_task_update',
  'draft_release_plan',
  'draft_event_plan',
  'draft_work_plan',
  'draft_update_plan',
  'save_doc',
] as const;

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
  /** The largest single prompt in the run, for context-window use. */
  peakInputTokens: z.number().int().nullable(),
  conversationId: IdSchema.nullable(),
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
