import { z } from 'zod';
import { IdSchema } from './common.js';

export const ConnectionMethodSchema = z.enum(['ROBLOX_OAUTH', 'ROBLOX_API_KEY']);
export const ConnectionStatusSchema = z.enum(['ACTIVE', 'DEGRADED', 'EXPIRED', 'REVOKED', 'ERROR']);
export const CapabilitySchema = z.enum([
  'UNIVERSE_READ',
  'DEVELOPER_PRODUCT_READ',
  'GAME_PASS_READ',
  'ANALYTICS_READ',
  'INSTANCE_READ',
]);
export const CapabilityStateSchema = z.enum([
  'AVAILABLE',
  'MISSING_SCOPE',
  'UNSUPPORTED',
  'ERROR',
  'UNKNOWN',
]);
export type CapabilityDto = z.infer<typeof CapabilitySchema>;
export type CapabilityStateDto = z.infer<typeof CapabilityStateSchema>;

export const CapabilityStatusDtoSchema = z.object({
  projectId: IdSchema,
  connectionId: IdSchema,
  capability: CapabilitySchema,
  state: CapabilityStateSchema,
  detail: z.string().nullable(),
  checkedAt: z.iso.datetime(),
});
export type CapabilityStatusDto = z.infer<typeof CapabilityStatusDtoSchema>;

/** A Roblox connection as the API shows it. Secrets never appear here. */
export const ConnectionDtoSchema = z.object({
  id: IdSchema,
  method: ConnectionMethodSchema,
  status: ConnectionStatusSchema,
  label: z.string(),
  isMock: z.boolean(),
  robloxOwner: z.object({ userId: z.string(), name: z.string().nullable() }).nullable(),
  scopes: z.array(z.object({ scope: z.string(), universeId: z.string().nullable() })),
  projectIds: z.array(IdSchema),
  createdAt: z.iso.datetime(),
  lastVerifiedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  lastError: z.string().nullable(),
});
export type ConnectionDto = z.infer<typeof ConnectionDtoSchema>;

/** What this server can offer, so the UI only shows working options. */
export const ConnectionOptionsDtoSchema = z.object({
  oauth: z.boolean(),
  apiKey: z.boolean(),
  mock: z.boolean(),
  /** False without a key service: secrets cannot be stored. */
  secretsAvailable: z.boolean(),
  scopes: z.array(z.string()),
});
export type ConnectionOptionsDto = z.infer<typeof ConnectionOptionsDtoSchema>;

/** Relative in-app path to return to after Roblox: `/app/<workspace>/...`. */
const ReturnToSchema = z
  .string()
  .max(256)
  .regex(/^\/app\/[a-z0-9-]{1,48}(\/[A-Za-z0-9._~-]{1,64}){0,6}$/, 'Invalid return path');

/**
 * Reconnect OAuth prompt for Roblox (OIDC space-delimited).
 * `select_account` is required for third-party apps (otherwise Roblox returns
 * “Account selection prompt is required for this request”); `consent` reopens the
 * experience picker and scopes; `login` asks the user to authenticate again.
 * @see https://create.roblox.com/docs/cloud/auth/oauth2-reference
 */
export const ROBLOX_RECONNECT_PROMPT = 'login consent select_account' as const;

export const StartOAuthRequestSchema = z
  .object({
    projectId: IdSchema.optional(),
    returnTo: ReturnToSchema,
    /**
     * Reconnect: force login + account picker + consent so the person can select the
     * experience and grant universe.analytics:read again. Scopes requested do not change.
     */
    prompt: z.literal(ROBLOX_RECONNECT_PROMPT).optional(),
  })
  .strict();
export type StartOAuthRequest = z.infer<typeof StartOAuthRequestSchema>;

export const StartOAuthResponseSchema = z.object({ authorizationUrl: z.string() });
export type StartOAuthResponse = z.infer<typeof StartOAuthResponseSchema>;

export const OAuthCallbackQuerySchema = z.object({
  code: z.string().min(1).max(2048).optional(),
  state: z.string().min(1).max(256).optional(),
  error: z.string().max(100).optional(),
});
export type OAuthCallbackQuery = z.infer<typeof OAuthCallbackQuerySchema>;

export const AddApiKeyRequestSchema = z
  .object({
    label: z.string().trim().min(1).max(100),
    apiKey: z.string().trim().min(20).max(4096),
    projectId: IdSchema.optional(),
  })
  .strict();
export type AddApiKeyRequest = z.infer<typeof AddApiKeyRequestSchema>;

/** Checks a pasted Open Cloud key with Roblox without storing it. */
export const CheckApiKeyRequestSchema = AddApiKeyRequestSchema.pick({ apiKey: true }).strict();
export type CheckApiKeyRequest = z.infer<typeof CheckApiKeyRequestSchema>;

export const CheckApiKeyResponseSchema = z.object({
  /** The key's name on Creator Hub. */
  name: z.string(),
  expiresAt: z.iso.datetime().nullable(),
  /** Universes the key is limited to; empty when it is not limited. */
  universeIds: z.array(z.string()),
  /** Read scopes shipLua uses that the key lacks, e.g. "universe.analytics:read". */
  missingScopes: z.array(z.string()),
  /** Scopes that can change a game. shipLua never uses them; the person should remove them. */
  writeScopes: z.array(z.string()),
});
export type CheckApiKeyResponse = z.infer<typeof CheckApiKeyResponseSchema>;

/**
 * Plain-language problem with pasted text before it is sent anywhere, or null when it looks like
 * an Open Cloud key. A .ROBLOSECURITY cookie is refused outright (ADR-0007).
 */
export function apiKeyPasteProblem(text: string): string | null {
  const key = text.trim();
  if (!key) return 'Paste the key you copied from Creator Hub.';
  if (/_\|WARNING:|ROBLOSECURITY/i.test(key)) {
    return 'That is a Roblox sign-in cookie, not an API key. Never share it. Delete it from your clipboard.';
  }
  if (/\s/.test(key))
    return 'The key has spaces or line breaks in it. Copy it again from Creator Hub.';
  if (key.length < 20) return 'That is too short to be an Open Cloud key. Copy the whole key.';
  if (key.length > 4096) return 'That is too long to be an Open Cloud key.';
  return null;
}

export const ConnectionParamsSchema = z
  .object({ orgId: IdSchema, connectionId: IdSchema })
  .strict();
export const ConnectionProjectParamsSchema = z
  .object({ orgId: IdSchema, connectionId: IdSchema, projectId: IdSchema })
  .strict();

/**
 * Server-side services a studio depends on, as states only. Never includes a key, a URL with
 * credentials, or any part of a secret.
 */
export const ServiceStateSchema = z.enum(['configured', 'missing', 'demo', 'off']);
export type ServiceState = z.infer<typeof ServiceStateSchema>;

export const ServiceStatusSchema = z.object({
  id: z.enum([
    'roblox_oauth',
    'roblox_sign_in',
    'key_service',
    'email',
    'ai',
    'ai_metering',
    'payments',
    'payments_webhook',
    'market',
  ]),
  state: ServiceStateSchema,
  /** A non-secret detail, e.g. "test mode" or the model name. */
  detail: z.string().nullable(),
});
export type ServiceStatusDto = z.infer<typeof ServiceStatusSchema>;

export const IntegrationStatusSchema = z.object({ services: z.array(ServiceStatusSchema) });
export type IntegrationStatusDto = z.infer<typeof IntegrationStatusSchema>;
