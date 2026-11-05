import { z } from 'zod';
import { IdSchema, OrgRoleSchema } from './common.js';

/**
 * Studio plugin link. The plugin signs in with a short code that a signed-in member approves on
 * the website (the device-code pattern), then calls the API with a bearer token that is scoped to
 * one workspace and one experience and can be revoked from the dashboard.
 */

/** Short code shown in Studio, e.g. "BKFW-QPTM". No vowels or look-alike characters. */
export const STUDIO_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const StudioUserCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform((value) => value.replace(/[^A-Z]/g, ''))
  .pipe(
    z
      .string()
      .regex(new RegExp(`^[${STUDIO_CODE_ALPHABET}]{8}$`), 'Enter the 8-letter code from Studio.'),
  )
  .transform((value) => `${value.slice(0, 4)}-${value.slice(4)}`);

export const StartStudioPairingSchema = z
  .object({
    placeName: z.string().trim().max(100).optional(),
    placeId: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    /** game.GameId: 0 for an unpublished place. Lets the website offer the right experience. */
    universeId: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    pluginVersion: z.string().trim().max(20).optional(),
  })
  .strict();
export type StartStudioPairing = z.infer<typeof StartStudioPairingSchema>;

export const StudioPairingStartedSchema = z.object({
  deviceCode: z.string(),
  userCode: z.string(),
  verifyUrl: z.string(),
  expiresInSeconds: z.number().int(),
  intervalSeconds: z.number().int(),
});
export type StudioPairingStarted = z.infer<typeof StudioPairingStartedSchema>;

export const ClaimStudioPairingSchema = z
  .object({ deviceCode: z.string().min(32).max(128) })
  .strict();

export const StudioLinkSchema = z.object({
  org: z.object({ id: IdSchema, name: z.string() }),
  project: z.object({ id: IdSchema, name: z.string() }),
  user: z.object({ displayName: z.string() }),
  role: OrgRoleSchema,
  canAudit: z.boolean(),
  canAsk: z.boolean(),
  /** Role may ask for an AI review; the server may still say AI review is not set up. */
  canReview: z.boolean(),
  /** The experience's page on the website. */
  dashboardUrl: z.string(),
});
export type StudioLinkDto = z.infer<typeof StudioLinkSchema>;

export const StudioPairingClaimSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('denied') }),
  z.object({ status: z.literal('expired') }),
  z.object({ status: z.literal('approved'), token: z.string(), link: StudioLinkSchema }),
]);
export type StudioPairingClaim = z.infer<typeof StudioPairingClaimSchema>;

/** What the website shows before a member approves a code. */
export const StudioPairingInfoSchema = z.object({
  userCode: z.string(),
  placeName: z.string().nullable(),
  placeId: z.string().nullable(),
  universeId: z.string().nullable(),
  /** The game as Roblox names it, when it is published and Roblox answered. */
  game: z.object({ name: z.string(), iconUrl: z.string().nullable() }).nullable(),
  /** The experience in this studio that already has this game. */
  match: z.object({ id: IdSchema, name: z.string() }).nullable(),
  expiresAt: z.iso.datetime(),
});
export type StudioPairingInfo = z.infer<typeof StudioPairingInfoSchema>;

/**
 * A Studio sign-in waiting from the same network as this browser, started in the last few
 * minutes. The website asks "Is this you?"; the member still compares the code with Studio.
 */
export const NearbyStudioPairingSchema = z.object({
  userCode: z.string(),
  placeName: z.string().nullable(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export type NearbyStudioPairingDto = z.infer<typeof NearbyStudioPairingSchema>;

/** Connect to an experience, or add the open game as a new one and connect to it. */
export const ApproveStudioPairingSchema = z
  .object({
    userCode: StudioUserCodeSchema,
    projectId: IdSchema.optional(),
    addExperience: z.literal(true).optional(),
  })
  .strict()
  .refine((value) => (value.projectId === undefined) !== (value.addExperience === undefined), {
    message: 'Choose an experience or add the open game',
  });
export type ApproveStudioPairing = z.infer<typeof ApproveStudioPairingSchema>;

export const StudioCodeParamsSchema = z
  .object({ orgId: IdSchema, userCode: StudioUserCodeSchema })
  .strict();

export const StudioTokenDtoSchema = z.object({
  id: IdSchema,
  label: z.string(),
  project: z.object({ id: IdSchema, name: z.string() }),
  user: z.object({ id: IdSchema, displayName: z.string() }),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime(),
  isMine: z.boolean(),
  /** Plugin version the Studio last reported; null for one that has not reported yet. */
  pluginVersion: z.string().nullable(),
  /** Newest plugin version, so the dashboard can say when a Studio is behind. */
  latestPluginVersion: z.string(),
});
export type StudioTokenDto = z.infer<typeof StudioTokenDtoSchema>;

/** A member's Studio plugin settings in this studio. */
export const StudioPreferencesSchema = z.object({
  /** Opening a place from another experience in this studio moves the plugin to it. */
  autoSwitch: z.boolean(),
});
export type StudioPreferencesDto = z.infer<typeof StudioPreferencesSchema>;

export const UpdateStudioPreferencesSchema = z.object({ autoSwitch: z.boolean() }).strict();
export type UpdateStudioPreferences = z.infer<typeof UpdateStudioPreferencesSchema>;

/** `mine=1` lists only the caller's own plugin sign-ins, applied before the list is capped. */
export const StudioTokenListQuerySchema = z.object({ mine: z.literal('1').optional() }).strict();
export type StudioTokenListQuery = z.infer<typeof StudioTokenListQuerySchema>;

export const StudioTokenParamsSchema = z.object({ orgId: IdSchema, tokenId: IdSchema }).strict();

/** Scripts and remotes read by the plugin from the open place. */
export const StudioSnapshotSchema = z
  .object({
    placeName: z.string().max(100).optional(),
    scripts: z
      .array(
        z
          .object({
            path: z.string().min(1).max(1000),
            className: z.enum(['Script', 'LocalScript', 'ModuleScript']),
            source: z.string().max(2 * 1024 * 1024),
            disabled: z.boolean().optional(),
            runContext: z.number().int().min(0).max(3).optional(),
          })
          .strict(),
      )
      .max(25_000),
    instances: z
      .array(
        z.object({ path: z.string().min(1).max(1000), className: z.string().max(100) }).strict(),
      )
      .max(50_000)
      .default([]),
  })
  .strict();
export type StudioSnapshot = z.infer<typeof StudioSnapshotSchema>;

export const StudioAuditQuerySchema = z
  .object({
    /** "1" also queues an AI review of the riskiest scripts. */
    aiReview: z.enum(['0', '1']).optional(),
  })
  .strict();
export type StudioAuditQuery = z.infer<typeof StudioAuditQuerySchema>;

export const StudioAuditRunParamsSchema = z.object({ auditRunId: IdSchema }).strict();
