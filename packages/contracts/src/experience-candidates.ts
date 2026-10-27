import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── Experience candidates (auto-setup) ─────────────
//
// Studio and AI tools notice experiences; a person adds them. Nothing here creates a project on its
// own: accepting a candidate is a member's action on the website.

const RobloxIdSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

export const ExperienceCandidateSourceSchema = z.enum(['studio', 'mcp']);
export type ExperienceCandidateSourceDto = z.infer<typeof ExperienceCandidateSourceSchema>;

export const ExperienceCandidateStatusSchema = z.enum(['pending', 'accepted', 'dismissed']);
export type ExperienceCandidateStatusDto = z.infer<typeof ExperienceCandidateStatusSchema>;

/** One setup step, recorded when it happened on the server. */
export const ExperienceSetupStepSchema = z.object({
  key: z.enum(['studio', 'mcp', 'place', 'universe', 'details']),
  label: z.string(),
  state: z.enum(['done', 'running', 'failed']),
  at: z.iso.datetime(),
  detail: z.string().nullable(),
});
export type ExperienceSetupStepDto = z.infer<typeof ExperienceSetupStepSchema>;

export const ExperienceCandidateSchema = z.object({
  id: IdSchema,
  placeId: z.string().nullable(),
  universeId: z.string().nullable(),
  name: z.string(),
  iconUrl: z.string().nullable(),
  source: ExperienceCandidateSourceSchema,
  /** The Studio or AI tool that noticed it, e.g. "Claude Code on my laptop". */
  sourceLabel: z.string(),
  status: ExperienceCandidateStatusSchema,
  steps: z.array(ExperienceSetupStepSchema),
  /** The place is not published, so there is no game to add yet. */
  unpublished: z.boolean(),
  /** The experience this became when accepted. */
  projectId: IdSchema.nullable(),
  /** Already in the studio: link to it instead of adding it again. */
  existingProjectId: IdSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ExperienceCandidateDto = z.infer<typeof ExperienceCandidateSchema>;

export const ExperienceCandidateListSchema = z.object({
  items: z.array(ExperienceCandidateSchema),
});
export type ExperienceCandidateListDto = z.infer<typeof ExperienceCandidateListSchema>;

export const ExperienceCandidateListQuerySchema = z
  .object({ status: ExperienceCandidateStatusSchema.optional() })
  .strict();

export const ExperienceCandidateParamsSchema = z
  .object({ orgId: IdSchema, candidateId: IdSchema })
  .strict();

/** Sent by the Studio plugin when it is connected and sees the open place. */
export const ReportStudioPlaceSchema = z
  .object({
    placeId: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    universeId: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    placeName: z.string().trim().max(100).optional(),
  })
  .strict();
export type ReportStudioPlace = z.infer<typeof ReportStudioPlaceSchema>;

/** What the plugin shows about the open place. */
export const StudioPlaceStatusSchema = z.discriminatedUnion('status', [
  /** The place belongs to the experience this Studio is connected to. */
  z.object({ status: z.literal('linked') }),
  /** Another experience had this place, and the plugin moved to it (auto-switch is on). */
  z.object({
    status: z.literal('switched'),
    project: z.object({ id: IdSchema, name: z.string() }),
  }),
  /** Another experience in the studio has this place. */
  z.object({
    status: z.literal('other_experience'),
    project: z.object({ id: IdSchema, name: z.string() }),
  }),
  /** Not in the studio yet; a candidate waits for someone to add it on the website. */
  z.object({ status: z.literal('proposed'), candidateId: IdSchema, reviewUrl: z.string() }),
  /** Someone chose not to add it. */
  z.object({ status: z.literal('dismissed') }),
  /** Unpublished place: nothing to add until it is published once. */
  z.object({ status: z.literal('unpublished') }),
]);
export type StudioPlaceStatusDto = z.infer<typeof StudioPlaceStatusSchema>;

/** MCP: an AI tool proposes an experience. One of the two ids is needed. */
export const ProposeExperienceSchema = z
  .object({
    placeId: RobloxIdSchema.optional(),
    universeId: RobloxIdSchema.optional(),
    name: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .refine((value) => value.placeId !== undefined || value.universeId !== undefined, {
    message: 'Give the place ID or the universe ID',
  });
export type ProposeExperience = z.infer<typeof ProposeExperienceSchema>;
