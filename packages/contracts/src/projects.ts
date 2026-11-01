import { z } from 'zod';
import { IdSchema } from './common.js';

export const ProjectNameSchema = z.string().trim().min(1).max(100);

/** Roblox universe ids are positive 64-bit integers; sent as strings to avoid precision loss. */
export const UniverseIdSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{0,18}$/, 'Enter the numeric universe id')
  // Guarded: zod runs refinements after a failed regex too, and BigInt throws on non-digits.
  .refine(
    (value) => !/^\d+$/.test(value) || BigInt(value) <= 9_223_372_036_854_775_807n,
    'Universe id is too large',
  );

export const CreateProjectRequestSchema = z
  .object({ name: ProjectNameSchema, robloxUniverseId: UniverseIdSchema.optional() })
  .strict();
export type CreateProjectRequest = z.infer<typeof CreateProjectRequestSchema>;

export const UpdateProjectRequestSchema = z
  .object({
    name: ProjectNameSchema.optional(),
    robloxUniverseId: UniverseIdSchema.nullable().optional(),
    status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
    /** Shared notes for the team and the assistant: goals, requirements, decisions. */
    notes: z.string().trim().max(10_000).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateProjectRequest = z.infer<typeof UpdateProjectRequestSchema>;

export const ProjectParamsSchema = z.object({ orgId: IdSchema, projectId: IdSchema }).strict();

export const SeveritySchema = z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']);
export type SeverityDto = z.infer<typeof SeveritySchema>;

export const SeverityCountsSchema = z.object({
  CRITICAL: z.number().int(),
  HIGH: z.number().int(),
  MEDIUM: z.number().int(),
  LOW: z.number().int(),
  INFO: z.number().int(),
});
export type SeverityCounts = z.infer<typeof SeverityCountsSchema>;

export const ProjectDtoSchema = z.object({
  id: IdSchema,
  name: z.string(),
  robloxUniverseId: z.string().nullable(),
  status: z.enum(['ACTIVE', 'ARCHIVED']),
  notes: z.string().nullable(),
  createdAt: z.iso.datetime(),
  /** Open findings by severity (excludes resolved, false positive and accepted risk). */
  openFindings: SeverityCountsSchema,
  lastAudit: z
    .object({
      id: IdSchema,
      status: z.string(),
      finishedAt: z.iso.datetime().nullable(),
      findingsTotal: z.number().int(),
    })
    .nullable(),
  /** How shipLua found the game; null when someone added it by hand. */
  discovery: z
    .object({
      via: z.enum(['studio', 'mcp', 'connection']),
      /** The Studio connection, AI tool (e.g. "Codex") or Roblox account that found it. */
      label: z.string().nullable(),
      at: z.iso.datetime(),
    })
    .nullable()
    .optional(),
});
export type ProjectDto = z.infer<typeof ProjectDtoSchema>;
export type ProjectDiscoveryDto = NonNullable<ProjectDto['discovery']>;

/** "Found in Roblox Studio", "Found via Codex", "Found from your Roblox connection". */
export function discoveryText(discovery: ProjectDiscoveryDto): string {
  if (discovery.via === 'studio') return 'Found in Roblox Studio';
  if (discovery.via === 'mcp') return `Found via ${discovery.label?.trim() || 'your AI tool'}`;
  return 'Found from your Roblox connection';
}

/** Where to look at a discovered game: its Creator Hub page when the universe is known. */
export function discoveryUrl(universeId: string | null): string | null {
  return universeId && /^\d+$/.test(universeId)
    ? `https://create.roblox.com/dashboard/creations/experiences/${universeId}/overview`
    : null;
}

/** Public Roblox numbers for one linked experience. Null when Roblox did not answer. */
export const ProjectLiveStatsSchema = z.object({
  projectId: IdSchema,
  playing: z.number().int().nullable(),
  visits: z.number().int().nullable(),
  favorites: z.number().int().nullable(),
  /** Share of thumbs-up votes, 0..1. */
  likeRatio: z.number().min(0).max(1).nullable(),
  thumbnailUrl: z.url().nullable(),
  iconUrl: z.url().nullable(),
  url: z.url(),
  /** Roblox's name for the game, when Roblox answered. */
  name: z.string().nullable().optional(),
});
export type ProjectLiveStats = z.infer<typeof ProjectLiveStatsSchema>;

export const ProjectsLiveResponseSchema = z.object({
  items: z.array(ProjectLiveStatsSchema),
  /** True only in local development, where numbers are fixed samples. */
  isDemo: z.boolean(),
  fetchedAt: z.iso.datetime(),
});
export type ProjectsLiveResponse = z.infer<typeof ProjectsLiveResponseSchema>;

/**
 * A Roblox game the studio's connected Roblox accounts can read but that is not an experience yet,
 * offered as a one-click add.
 */
export const AddableExperienceSchema = z.object({
  universeId: z.string(),
  /** Roblox's name for the game; null when Roblox did not answer. */
  name: z.string().nullable(),
  iconUrl: z.url().nullable(),
  playing: z.number().int().nullable(),
  /** The Roblox account that gives access, e.g. "@builder". */
  via: z.string(),
  /** Set when the game is already in the studio but archived: offer Restore, not Add. */
  archivedProjectId: z.string().nullable().optional(),
});
export type AddableExperienceDto = z.infer<typeof AddableExperienceSchema>;

/** The label shown and saved when Roblox does not say a game's name. */
export const GAME_NAME_FALLBACK = 'Experience';

/** True for a stand-in name: "Experience", or the older "Universe <id>". */
export function isPlaceholderGameName(name: string, universeId: string | null): boolean {
  const trimmed = name.trim();
  return (
    trimmed === GAME_NAME_FALLBACK || (universeId !== null && trimmed === `Universe ${universeId}`)
  );
}

/** The name to show: Roblox's name instead of a stand-in when known, else "Experience". */
export function gameDisplayName(
  project: { name: string; robloxUniverseId: string | null },
  robloxName?: string | null,
): string {
  if (!isPlaceholderGameName(project.name, project.robloxUniverseId)) return project.name;
  return robloxName?.trim() || GAME_NAME_FALLBACK;
}

/** Whether the studio's plan allows another game; the server checks again on every add. */
export const GameAllowanceSchema = z.object({
  planName: z.string(),
  /** Null when the plan has no game limit. */
  limit: z.number().int().nullable(),
  used: z.number().int(),
  canAdd: z.boolean(),
});
export type GameAllowanceDto = z.infer<typeof GameAllowanceSchema>;
