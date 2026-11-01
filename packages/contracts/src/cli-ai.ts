import { z } from 'zod';
import { BILLING_PLANS } from './billing.js';

// ───────────── Hosted model tiers ─────────────

/**
 * shipLua's own names for its hosted models, so plans and screens never depend on a provider's
 * model names. Which model sits in each tier is server configuration (AI_MODEL_TIERS); renaming
 * a tier is this one table.
 */
export const HOSTED_TIERS = ['lite', 'plus', 'max'] as const;
export const HostedTierSchema = z.enum(HOSTED_TIERS);
export type HostedTier = z.infer<typeof HostedTierSchema>;
/** Shown wherever hosted AI is refused because the plan has no shipLua tier (Individual today). */
export const NO_HOSTED_AI_MESSAGE = 'Your plan has no shipLua AI. Use your own key or upgrade.';

/** The access a studio has to shipLua-hosted AI: its plan's tiers, or every tier when exempt. */
export interface HostedAiAccess {
  tiers: readonly HostedTier[];
  /** Staff studios and beta testers keep every model on any plan. */
  unrestricted: boolean;
}

export function hasHostedAi(access: HostedAiAccess): boolean {
  return access.unrestricted || access.tiers.length > 0;
}

export const HOSTED_TIER_NAMES: Record<HostedTier, string> = {
  lite: 'shipLua Lite',
  plus: 'shipLua Plus',
  max: 'shipLua Max',
};

// ───────────── shiplua chat and the AI mode (CLI and dashboard) ─────────────

/** credits: the shipLua server runs the model with its own keys. own: the member's key or AI CLI. */
export const AI_MODES = ['credits', 'own'] as const;
export const AiModeSchema = z.enum(AI_MODES);
export type AiModeDto = z.infer<typeof AiModeSchema>;

export const SetAiModeRequestSchema = z.object({ mode: AiModeSchema }).strict();
export type SetAiModeRequest = z.infer<typeof SetAiModeRequestSchema>;

export const CliMessagesSchema = z.object({
  used: z.number().int(),
  limit: z.number().int(),
  resetsAt: z.iso.datetime(),
  /** False for staff studios: neither messages nor credits are counted. Older servers omit it. */
  counted: z.boolean().optional(),
});
export type CliMessagesDto = z.infer<typeof CliMessagesSchema>;

export const CliAiStatusSchema = z.object({
  mode: AiModeSchema,
  plan: z.object({ id: z.enum(BILLING_PLANS), name: z.string() }),
  /** Whether `shiplua chat` may run for this studio (beta testers, Pro and up). */
  access: z.object({ allowed: z.boolean(), reason: z.string().nullable() }),
  credits: z.object({
    available: z.number().int(),
    spentThisPeriod: z.number().int(),
    /** The plan's hard monthly cap; null means none. */
    hardCap: z.number().int().nullable(),
    periodEnd: z.iso.datetime(),
  }),
  /** The model credits mode runs on; null when this server has no hosted AI. */
  hostedModel: z.string().nullable(),
  /** Hosted chat messages this billing period. Own-key chat is never counted. */
  messages: CliMessagesSchema,
});
export type CliAiStatusDto = z.infer<typeof CliAiStatusSchema>;

const TextBlock = z.object({ type: z.literal('text'), text: z.string().max(100_000) }).strict();
const ToolUseBlock = z
  .object({
    type: z.literal('tool_use'),
    id: z.string().max(100),
    name: z.string().max(64),
    input: z.unknown(),
  })
  .strict();
const ToolResultBlock = z
  .object({
    type: z.literal('tool_result'),
    tool_use_id: z.string().max(100),
    content: z.string().max(100_000),
    is_error: z.boolean().optional(),
  })
  .strict();
/** Thinking blocks the server returned, sent back unchanged as the provider requires. */
const OpaqueBlock = z
  .object({
    type: z.literal('opaque'),
    value: z.object({ type: z.enum(['thinking', 'redacted_thinking']) }).loose(),
  })
  .strict();

export const CliChatBlockSchema = z.discriminatedUnion('type', [
  TextBlock,
  ToolUseBlock,
  ToolResultBlock,
  OpaqueBlock,
]);
export type CliChatBlock = z.infer<typeof CliChatBlockSchema>;

/**
 * One model turn of `shiplua chat` in credits mode. The client sends the conversation and the
 * tools it runs locally; the server adds its own system prompt and holds the provider keys.
 */
export const CliChatRequestSchema = z
  .object({
    messages: z
      .array(
        z
          .object({
            role: z.enum(['user', 'assistant']),
            content: z.array(CliChatBlockSchema).min(1).max(100),
          })
          .strict(),
      )
      .min(1)
      .max(200),
    /** From the previous reply when it asked for tools; proves this request continues it. */
    continuation: z.string().min(20).max(128).optional(),
    tools: z
      .array(
        z
          .object({
            name: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
            description: z.string().max(4_000),
            input_schema: z.record(z.string(), z.unknown()),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
export type CliChatRequest = z.infer<typeof CliChatRequestSchema>;

export interface CliChatResponseDto {
  content: CliChatBlock[];
  stopReason: string | null;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
  credits: { used: number; available: number };
  /** The tier the turn ran on, e.g. "shipLua Lite", and the studio's plan name. */
  tier: { id: HostedTier; name: string };
  plan: string;
  /** Hosted chat messages after this turn. */
  messages: CliMessagesDto;
  /** Send back with the tool results so they continue this message instead of counting anew. */
  continuation: string | null;
}

/** Why a dashboard feature is not open to this member right now. */
export const CLI_FEATURE_LOCKS = ['plan', 'two_step', 'role', 'approval'] as const;
export type CliFeatureLockKind = (typeof CLI_FEATURE_LOCKS)[number];

export interface CliFeatureDto {
  key: string;
  /** Dashboard area, e.g. "Analytics", "Experiments". */
  area: string;
  label: string;
  /** available: the member can use it; approval: only after a person approves on the web; locked: not now. */
  status: 'available' | 'approval' | 'locked';
  /** What the CLI agent may do: do it, draft it for a person to approve, or never touch it. */
  ai: 'does' | 'drafts' | 'never';
  locks: { kind: CliFeatureLockKind; text: string }[];
  /** Dashboard path under /app/<studio>/, e.g. "analytics". */
  path: string;
}

/** `shiplua chat` /features and the shiplua_features tool: the whole dashboard, by area. */
export interface CliFeaturesDto {
  plan: { id: string; name: string };
  role: string;
  twoStep: { enabled: boolean; required: boolean };
  features: CliFeatureDto[];
  /** Plan limits that are close or reached, in words. */
  warnings: string[];
}
