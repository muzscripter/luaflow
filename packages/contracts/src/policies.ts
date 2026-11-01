import { z } from 'zod';
import { IdSchema } from './common.js';

export const PolicyKindSchema = z.enum(['TERMS', 'DATA_USE']);
export type PolicyKind = z.infer<typeof PolicyKindSchema>;

/**
 * Seeded versions. The database is the source of truth at runtime; clients may send these
 * at sign-up after reading GET /auth/policies/current.
 */
export const SEEDED_POLICY_VERSIONS = {
  TERMS: '2026-11-01.3',
  DATA_USE: '2026-11-01.3',
} as const;

/** Purpose/version tag stored with AI-improvement opt-in. */
export const AI_IMPROVEMENT_CONSENT_VERSION = '2026-10-28.1';

/** Shown with the policies only while a current version is still marked as a draft. */
export const DRAFT_POLICY_BANNER =
  'DRAFT for lawyer review. Not final legal terms; a lawyer must review them before launch.';

export const PolicyDocumentSchema = z.object({
  id: IdSchema,
  kind: PolicyKindSchema,
  version: z.string(),
  contentHash: z.string(),
  title: z.string(),
  body: z.string(),
  /** True while the published text is still a lawyer-review draft. */
  draft: z.boolean(),
  effectiveAt: z.iso.datetime(),
});
export type PolicyDocumentDto = z.infer<typeof PolicyDocumentSchema>;

export const CurrentPoliciesSchema = z.object({
  documents: z.array(PolicyDocumentSchema),
  /** Empty when no current version is a draft. */
  banner: z.string(),
});
export type CurrentPoliciesDto = z.infer<typeof CurrentPoliciesSchema>;

export const PolicyAcceptanceStatusSchema = z.object({
  needsAcceptance: z.boolean(),
  current: z.array(
    z.object({
      kind: PolicyKindSchema,
      version: z.string(),
      title: z.string(),
      draft: z.boolean(),
    }),
  ),
  accepted: z.array(
    z.object({
      kind: PolicyKindSchema,
      version: z.string(),
      acceptedAt: z.iso.datetime(),
    }),
  ),
});
export type PolicyAcceptanceStatusDto = z.infer<typeof PolicyAcceptanceStatusSchema>;

export const AcceptPoliciesRequestSchema = z
  .object({
    termsVersion: z.string().trim().min(1).max(32),
    dataUseVersion: z.string().trim().min(1).max(32),
    /** The member confirms they are 13 or older (with a guardian's permission if under 18). */
    ageConfirmed: z.literal(true, { error: 'Confirm you are 13 or older to continue.' }),
  })
  .strict();
export type AcceptPoliciesRequest = z.infer<typeof AcceptPoliciesRequestSchema>;

/** Versions the member affirms at sign-up (must match current published documents). */
export const PolicyAcceptanceInputSchema = z
  .object({
    termsVersion: z.string().trim().min(1).max(32),
    dataUseVersion: z.string().trim().min(1).max(32),
    /** The member confirms they are 13 or older (with a guardian's permission if under 18). */
    ageConfirmed: z.literal(true, { error: 'Confirm you are 13 or older to continue.' }),
  })
  .strict();
export type PolicyAcceptanceInput = z.infer<typeof PolicyAcceptanceInputSchema>;

export const AiImprovementPrefsSchema = z.object({
  optedIn: z.boolean(),
  optedInAt: z.iso.datetime().nullable(),
  consentVersion: z.string().nullable(),
  /** Explains what the toggle covers; shown in Settings. */
  description: z.string(),
});
export type AiImprovementPrefsDto = z.infer<typeof AiImprovementPrefsSchema>;

export const UpdateAiImprovementRequestSchema = z
  .object({
    optedIn: z.boolean(),
  })
  .strict();
export type UpdateAiImprovementRequest = z.infer<typeof UpdateAiImprovementRequestSchema>;
