import { z } from 'zod';
import {
  AGENT_READ_TOOL_NAMES,
  AgentInstructionsSchema,
  AgentNameSchema,
  AgentReadsSchema,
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
