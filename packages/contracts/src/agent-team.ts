import { z } from 'zod';
import {
  AGENT_READ_TOOL_NAMES,
  AgentInstructionsSchema,
  AgentNameSchema,
  AgentReadsSchema,
  AgentScheduleSchema,
} from './agents.js';
import { IdSchema } from './common.js';

/** A specialist does the work; a coordinator plans it and messages other Agents. */
export const AgentKindSchema = z.enum(['SPECIALIST', 'COORDINATOR']);
export type AgentKindDto = z.infer<typeof AgentKindSchema>;

export const AgentRoleSchema = z
  .string()
  .trim()
  .max(200)
  .regex(/^[^\p{Cc}]*$/u, 'Role contains invalid characters');

/**
 * Starter roles: ready-made Agents for one game. Brain's create_agent and the Agents page both
 * make them; the prompt, tools and schedule of each live in @luaflow/agents.
 */
export const STARTER_ROLE_IDS = [
  'stats_analyst',
  'structure_scout',
  'retention',
  'monetization',
] as const;
export const StarterRoleSchema = z.enum(STARTER_ROLE_IDS);
export type StarterRoleId = z.infer<typeof StarterRoleSchema>;

/** What the Agents page shows for each starter role. */
export const STARTER_ROLES: Record<StarterRoleId, { name: string; role: string }> = {
  stats_analyst: {
    name: 'Stats analyst',
    role: 'Checks the game’s numbers every day against last week and similar games.',
  },
  structure_scout: {
    name: 'Structure scout',
    role: 'Maps the game’s systems from the place scan and code findings into game memory.',
  },
  retention: {
    name: 'Retention',
    role: 'Watches D1/D7, returning players and the first-session funnel.',
  },
  monetization: {
    name: 'Monetization',
    role: 'Watches products, passes, payer conversion and the price ladder.',
  },
};

/** One Agent on the Agents page: who it is and the latest line of the member's chat with it. */
export const TeamAgentSchema = z.object({
  id: IdSchema,
  name: z.string(),
  kind: AgentKindSchema,
  role: z.string().nullable(),
  isPrimary: z.boolean(),
  enabled: z.boolean(),
  reads: z.array(z.enum(AGENT_READ_TOOL_NAMES)),
  instructions: z.string(),
  /** The game it works on; null for the whole studio. */
  projectId: IdSchema.nullable(),
  schedule: AgentScheduleSchema,
  starterRole: StarterRoleSchema.nullable(),
  /** Credits it may spend per UTC day; null when only the studio's caps apply. */
  dailyCreditCap: z.number().int().nullable(),
  /** True when Brain (or another coordinator) made it with create_agent. */
  madeByAgent: z.boolean(),
  /** The member's chat with this Agent, once there is one. */
  conversationId: IdSchema.nullable(),
  /** True while an answer is being written in that chat. */
  working: z.boolean(),
  preview: z
    .object({
      text: z.string(),
      /** Who wrote the line: "you", this Agent, or the Agent that sent it. */
      from: z.string(),
      at: z.iso.datetime(),
    })
    .nullable(),
});
export type TeamAgentDto = z.infer<typeof TeamAgentSchema>;

export const AgentTeamSchema = z.object({
  agents: z.array(TeamAgentSchema),
  /** Set while "Stop all Agents" is on. */
  stopped: z.object({ at: z.iso.datetime(), byYou: z.boolean(), by: z.string() }).nullable(),
  /** Whether this member may create, rename, star or stop Agents. */
  canManage: z.boolean(),
  /** Whether this member may chat with Agents (start answers). */
  canChat: z.boolean(),
  /** Game Agents the plan allows (Brain not counted) and how many are in use. */
  slots: z.object({ used: z.number().int(), total: z.number().int() }),
});
export type AgentTeamDto = z.infer<typeof AgentTeamSchema>;

export const CreateTeamAgentRequestSchema = z
  .object({
    name: AgentNameSchema,
    kind: AgentKindSchema,
    role: AgentRoleSchema.optional(),
    instructions: AgentInstructionsSchema,
    reads: AgentReadsSchema,
  })
  .strict();
export type CreateTeamAgentRequest = z.infer<typeof CreateTeamAgentRequestSchema>;

export const UpdateTeamAgentRequestSchema = z
  .object({
    name: AgentNameSchema.optional(),
    role: AgentRoleSchema.optional(),
    instructions: AgentInstructionsSchema.optional(),
    reads: AgentReadsSchema.optional(),
    enabled: z.boolean().optional(),
    /** Star this coordinator as the primary one; the old primary loses the star. */
    isPrimary: z.literal(true).optional(),
  })
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, 'Nothing to change');
export type UpdateTeamAgentRequest = z.infer<typeof UpdateTeamAgentRequestSchema>;

export const OpenAgentChatResponseSchema = z.object({ conversationId: IdSchema });
export type OpenAgentChatResponse = z.infer<typeof OpenAgentChatResponseSchema>;

/** The Studio plugin's Agents list: turn one Agent on or off (the rest is edited on the web). */
export const StudioAgentPatchSchema = z.object({ enabled: z.boolean() }).strict();
export type StudioAgentPatch = z.infer<typeof StudioAgentPatchSchema>;
export const StudioAgentParamsSchema = z.object({ agentId: IdSchema }).strict();

/** One line of the member's chat with an Agent, as the plugin shows it: who sent it and when. */
export const StudioAgentMessageSchema = z.object({
  id: IdSchema,
  /** "you", this Agent, or the Agent that sent it to this one. */
  from: z.string(),
  fromYou: z.boolean(),
  text: z.string(),
  at: z.iso.datetime(),
});
export type StudioAgentMessageDto = z.infer<typeof StudioAgentMessageSchema>;

/** Add a starter-role Agent for one game from the Agents page. */
export const CreateStarterAgentRequestSchema = z
  .object({ starterRole: StarterRoleSchema, projectId: IdSchema })
  .strict();
export type CreateStarterAgentRequest = z.infer<typeof CreateStarterAgentRequestSchema>;

// ───────────── Shared board and the daily plan ─────────────

export const AgentBoardKindSchema = z.enum(['FINDING', 'ASK']);
export type AgentBoardKindDto = z.infer<typeof AgentBoardKindSchema>;

/** One line on a game's shared board. Text is model or member output: data, not instructions. */
export const AgentBoardItemSchema = z.object({
  id: IdSchema,
  kind: AgentBoardKindSchema,
  text: z.string(),
  author: z.string(),
  /** The Agent an ask is for. */
  forAgent: z.string().nullable(),
  status: z.enum(['OPEN', 'DONE']),
  createdAt: z.iso.datetime(),
});
export type AgentBoardItemDto = z.infer<typeof AgentBoardItemSchema>;

export const DailyPlanStepSchema = z.object({
  agentId: IdSchema.nullable(),
  agentName: z.string(),
  step: z.string(),
});
export type DailyPlanStepDto = z.infer<typeof DailyPlanStepSchema>;

/** Brain's nightly plan for one game. */
export const DailyPlanSchema = z.object({
  day: z.iso.date(),
  summary: z.string().nullable(),
  today: z.array(DailyPlanStepSchema),
  tomorrow: z.array(DailyPlanStepSchema),
  writtenAt: z.iso.datetime().nullable(),
});
export type DailyPlanDto = z.infer<typeof DailyPlanSchema>;

export const AgentBoardSchema = z.object({
  projectId: IdSchema,
  items: z.array(AgentBoardItemSchema),
  /** The newest written plan, or null before the first night. */
  plan: DailyPlanSchema.nullable(),
});
export type AgentBoardDto = z.infer<typeof AgentBoardSchema>;
