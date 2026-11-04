import { z } from 'zod';
import { AnswerDownReasonSchema } from './answer-feedback.js';
import { IdSchema } from './common.js';
import {
  AgentConfidenceSchema,
  AgentRunStatusSchema,
  AgentRunStepSchema,
  TaskDraftSchema,
} from './agents.js';
import { DocLinkSchema } from './docs.js';

// ───────────── Conversations with the studio assistant ─────────────

const MessageTextSchema = z
  .string()
  .trim()
  .min(2, 'Write a little more')
  .max(2000, 'Keep a message under 2000 characters');

const NamedRefSchema = z.object({ id: IdSchema, name: z.string() });

/** A model id from the server's allow-list, e.g. "claude-sonnet-5-5". */
export const ModelIdSchema = z
  .string()
  .trim()
  .max(64)
  .regex(/^[a-z0-9][a-z0-9.-]*$/, 'Unknown model');

/**
 * Adaptive thinking effort for models that support it (Opus/Sonnet 5.5+). Maps to
 * `thinking: {type:'adaptive'}` + `output_config.effort` on the Messages API.
 */
export const ThinkingEffortSchema = z.enum(['low', 'medium', 'high', 'max']);
export type ThinkingEffort = z.infer<typeof ThinkingEffortSchema>;

/** One model the member may pick, as the server describes it. */
export const AiModelOptionSchema = z.object({
  id: z.string(),
  provider: z.enum(['anthropic', 'mock']),
  label: z.string(),
  contextWindow: z.number().int().nullable(),
  strengths: z.array(z.string()),
  tier: z.enum(['deep', 'balanced', 'fast', 'demo']),
  /** shipLua's tier name for plans and screens (Lite, Plus, Max). Absent from older servers. */
  hostedTier: z.enum(['lite', 'plus', 'max']).optional(),
  isDefault: z.boolean(),
  /** When true the thinking-mode dropdown is shown and effort is sent to the provider. */
  supportsThinking: z.boolean(),
});
export type AiModelOptionDto = z.infer<typeof AiModelOptionSchema>;

export const AiModelsSchema = z.object({
  provider: z.enum(['anthropic', 'mock', 'off']),
  /** What a new conversation uses when nothing is picked: the member's default, else the server's. */
  defaultModel: z.string().nullable(),
  /** The server's own default, shown next to the member's choice in settings. */
  serverDefaultModel: z.string().nullable(),
  models: z.array(AiModelOptionSchema),
  /** Shown once when the plan moves a saved model, conversation or scheduled agent to another. */
  planNotice: z.string().nullable(),
  /**
   * True when nothing is picked and the router chooses per message (Haiku for lookups, Sonnet
   * for analysis, Opus for hard multi-step work), within the plan's models.
   */
  autoRoute: z.boolean(),
});
export type AiModelsDto = z.infer<typeof AiModelsSchema>;

/** A record an answer cites. Only records the run's tools returned can be cited. */
export const CitedSourceSchema = z.object({
  ref: z.string(),
  kind: z.enum(['task', 'release', 'event', 'finding', 'experience', 'metric', 'playbook', 'doc']),
  label: z.string(),
  target: z.record(z.string(), z.union([z.string(), z.number()])),
});
export type CitedSourceDto = z.infer<typeof CitedSourceSchema>;

/** Library docs dragged or picked into a message; the assistant reads them as data. */
const AttachedDocsSchema = z.array(IdSchema).max(5, 'Attach up to 5 docs');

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
    model: ModelIdSchema.optional(),
    /** Adaptive thinking effort; ignored when the model does not support it. */
    thinkingEffort: ThinkingEffortSchema.optional(),
    docIds: AttachedDocsSchema.optional(),
  })
  .strict();
export type StartConversationRequest = z.infer<typeof StartConversationRequestSchema>;

export const SendMessageRequestSchema = z
  .object({ text: MessageTextSchema, docIds: AttachedDocsSchema.optional() })
  .strict();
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
    /** Archived conversations leave the main list; every message stays. */
    archived: z.boolean().optional(),
    projectId: IdSchema.nullable().optional(),
    releaseId: IdSchema.nullable().optional(),
    eventId: IdSchema.nullable().optional(),
    /** Null goes back to the server default. */
    model: ModelIdSchema.nullable().optional(),
    /** Null resets to the server default (medium) for models that support thinking. */
    thinkingEffort: ThinkingEffortSchema.nullable().optional(),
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
  archivedAt: z.iso.datetime().nullable(),
  context: ConversationContextSchema,
  /** The picked model, or null for the server default. */
  model: z.string().nullable(),
  /** Adaptive thinking effort, or null for the server default. */
  thinkingEffort: ThinkingEffortSchema.nullable(),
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
  model: z.string().nullable(),
  inputTokens: z.number().int().nullable(),
  outputTokens: z.number().int().nullable(),
  /** What the run did, step by step, as it happens. Summaries only, never prompt text. */
  steps: z.array(AgentRunStepSchema),
  /** Citations by position: the answer's [1] is sources[0]. Null when it named something it never read. */
  sources: z.array(CitedSourceSchema.nullable()),
  /** This member's thumbs on the answer, when they left one. */
  feedback: z
    .object({
      rating: z.union([z.literal(1), z.literal(-1)]),
      reason: AnswerDownReasonSchema.nullable(),
      comment: z.string().nullable(),
    })
    .nullable(),
  /** Why the router picked the model when nobody chose one, e.g. "Analysis: Sonnet". */
  routeReason: z.string().nullable(),
});
export type ConversationRunDto = z.infer<typeof ConversationRunSchema>;

export const ConversationMessageSchema = z.object({
  id: IdSchema,
  role: z.enum(['USER', 'ASSISTANT']),
  text: z.string(),
  /** Set when another Agent sent this message ("Message sent from <name>"), not the member. */
  sender: z.object({ agentId: IdSchema.nullable(), name: z.string() }).nullable(),
  /** On a member's message: the run answering it. On an answer: the run that wrote it. */
  run: ConversationRunSchema.nullable(),
  /** Proposals the answer made, waiting for a person or already decided. */
  drafts: z.array(TaskDraftSchema),
  /** Docs the answer saved to the Library. */
  docs: z.array(DocLinkSchema),
  /** Docs the member attached to their message. */
  attachments: z.array(DocLinkSchema),
  /** True when the message is older than what the model still sees. */
  compacted: z.boolean(),
  /** True when the member restored an earlier checkpoint and the model no longer reads it. */
  rewound: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type ConversationMessageDto = z.infer<typeof ConversationMessageSchema>;

export const ConversationUsageSchema = z.object({
  /** The model of the latest answer. */
  model: z.string().nullable(),
  /** The model the next answer will use. */
  nextModel: z.string().nullable(),
  isMock: z.boolean(),
  /** Tokens the provider reported for this conversation, all turns together. */
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  /** The largest prompt of the latest answer. */
  lastPromptTokens: z.number().int().nullable(),
  /** The model's documented context window, when shipLua knows it. */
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
  checkpoints: z.array(
    z.object({
      id: IdSchema,
      messageId: IdSchema,
      label: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
});
export type ConversationDetailDto = z.infer<typeof ConversationDetailSchema>;

export const ConversationListQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    /** "archived" lists only archived conversations; the default leaves them out. */
    view: z.enum(['active', 'archived']).optional(),
  })
  .strict();
export type ConversationListQuery = z.infer<typeof ConversationListQuerySchema>;

export const ConversationParamsSchema = z
  .object({ orgId: IdSchema, conversationId: IdSchema })
  .strict();

/** How many messages the model sees in full; older ones live on in the notes. */
export const CONVERSATION_WINDOW = 8;

export const CreateCheckpointRequestSchema = z
  .object({
    messageId: IdSchema,
    label: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^\p{Cc}]+$/u, 'Label contains invalid characters')
      .optional(),
  })
  .strict();
export type CreateCheckpointRequest = z.infer<typeof CreateCheckpointRequestSchema>;

export const CheckpointParamsSchema = z
  .object({ orgId: IdSchema, conversationId: IdSchema, checkpointId: IdSchema })
  .strict();

/** Answers one member may have waiting at once, across all their conversations. */
export const MAX_ACTIVE_ANSWERS_PER_MEMBER = 2;
