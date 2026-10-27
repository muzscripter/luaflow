import { z } from 'zod';
import { IdSchema } from './common.js';
import { AgentConfidenceSchema, AgentRunStatusSchema, TaskDraftSchema } from './agents.js';

// ───────────── Conversations with the studio assistant ─────────────

const MessageTextSchema = z
  .string()
  .trim()
  .min(2, 'Write a little more')
  .max(2000, 'Keep a message under 2000 characters');

const NamedRefSchema = z.object({ id: IdSchema, name: z.string() });

/** What a conversation is about. The assistant reads these first; all are optional. */
export const ConversationContextSchema = z.object({
  project: NamedRefSchema.nullable(),
  release: NamedRefSchema.nullable(),
  event: NamedRefSchema.nullable(),
});
export type ConversationContextDto = z.infer<typeof ConversationContextSchema>;

export const StartConversationRequestSchema = z
  .object({
    text: MessageTextSchema,
    projectId: IdSchema.optional(),
    releaseId: IdSchema.optional(),
    eventId: IdSchema.optional(),
  })
  .strict();
export type StartConversationRequest = z.infer<typeof StartConversationRequestSchema>;

export const SendMessageRequestSchema = z.object({ text: MessageTextSchema }).strict();
export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

export const ConversationTitleSchema = z
  .string()
  .trim()
  .min(1, 'Give it a title')
  .max(80)
  .regex(/^[^\p{Cc}]+$/u, 'Title contains invalid characters');

export const UpdateConversationRequestSchema = z
  .object({
    title: ConversationTitleSchema.optional(),
    pinned: z.boolean().optional(),
    projectId: IdSchema.nullable().optional(),
    releaseId: IdSchema.nullable().optional(),
    eventId: IdSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateConversationRequest = z.infer<typeof UpdateConversationRequestSchema>;

export const ConversationSummarySchema = z.object({
  id: IdSchema,
  /** Null until the first answer names it. */
  title: z.string().nullable(),
  titleSource: z.enum(['AUTO', 'MANUAL']),
  pinned: z.boolean(),
  context: ConversationContextSchema,
  /** True while an answer is being written. */
  answering: z.boolean(),
  lastMessageAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});
export type ConversationSummaryDto = z.infer<typeof ConversationSummarySchema>;

export const ConversationRunSchema = z.object({
  id: IdSchema,
  status: AgentRunStatusSchema,
  headline: z.string().nullable(),
  confidence: AgentConfidenceSchema.nullable(),
  nextProposals: z.array(z.string()),
  errorMessage: z.string().nullable(),
  toolCalls: z.number().int(),
  isMock: z.boolean(),
});
export type ConversationRunDto = z.infer<typeof ConversationRunSchema>;

export const ConversationMessageSchema = z.object({
  id: IdSchema,
  role: z.enum(['USER', 'ASSISTANT']),
  text: z.string(),
  /** On a member's message: the run answering it. On an answer: the run that wrote it. */
  run: ConversationRunSchema.nullable(),
  /** Proposals the answer made, waiting for a person or already decided. */
  drafts: z.array(TaskDraftSchema),
  /** True when the message is older than what the model still sees. */
  compacted: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type ConversationMessageDto = z.infer<typeof ConversationMessageSchema>;

export const ConversationUsageSchema = z.object({
  model: z.string().nullable(),
  isMock: z.boolean(),
  /** Tokens the provider reported for this conversation, all turns together. */
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  /** The largest prompt of the latest answer. */
  lastPromptTokens: z.number().int().nullable(),
  /** The model's documented context window, when ShipLua knows it. */
  contextWindow: z.number().int().nullable(),
  /** The studio's daily AI allowance, shared by agents and conversations. */
  runsToday: z.number().int(),
  runsPerDay: z.number().int(),
});
export type ConversationUsageDto = z.infer<typeof ConversationUsageSchema>;

export const ConversationDetailSchema = ConversationSummarySchema.extend({
  notes: z.string().nullable(),
  compactedCount: z.number().int(),
  messages: z.array(ConversationMessageSchema),
  usage: ConversationUsageSchema,
});
export type ConversationDetailDto = z.infer<typeof ConversationDetailSchema>;

export const ConversationListQuerySchema = z
  .object({ q: z.string().trim().max(100).optional() })
  .strict();
export type ConversationListQuery = z.infer<typeof ConversationListQuerySchema>;

export const ConversationParamsSchema = z
  .object({ orgId: IdSchema, conversationId: IdSchema })
  .strict();

/** How many messages the model sees in full; older ones live on in the notes. */
export const CONVERSATION_WINDOW = 8;
