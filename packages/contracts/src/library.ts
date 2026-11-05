import { z } from 'zod';
import { DisplayNameSchema, IdSchema } from './common.js';
import { AgentRunBriefSchema, AgentScheduleSchema } from './agents.js';
import { ModelIdSchema } from './conversations.js';

// ───────────── Library: a member's pinned and recent work ─────────────

const NamedRefSchema = z.object({ id: IdSchema, name: z.string() });

/** One thing in a member's library. Conversations are their own; experiences are the studio's. */
export const LibraryItemSchema = z.object({
  kind: z.enum(['conversation', 'experience']),
  id: IdSchema,
  title: z.string(),
  /** The experience a conversation is about, or null. */
  project: NamedRefSchema.nullable(),
  pinned: z.boolean(),
  /** Last message for a conversation; when the member last opened an experience. */
  at: z.iso.datetime().nullable(),
  /** True while an answer is being written. Always false for experiences. */
  answering: z.boolean(),
});
export type LibraryItemDto = z.infer<typeof LibraryItemSchema>;

export const LibrarySchema = z.object({
  pinned: z.array(LibraryItemSchema),
  /** Newest first, pinned items left out. */
  recent: z.array(LibraryItemSchema),
});
export type LibraryDto = z.infer<typeof LibrarySchema>;

export const LibraryProjectParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema })
  .strict();

export const UpdateLibraryProjectRequestSchema = z.object({ pinned: z.boolean() }).strict();
export type UpdateLibraryProjectRequest = z.infer<typeof UpdateLibraryProjectRequestSchema>;

// ───────────── Search across the studio ─────────────

export const SEARCH_KINDS = [
  'conversation',
  'experience',
  'task',
  'release',
  'event',
  'agent',
  'doc',
] as const;
export const SearchKindSchema = z.enum(SEARCH_KINDS);
export type SearchKind = z.infer<typeof SearchKindSchema>;

export const SearchQuerySchema = z
  .object({ q: z.string().trim().min(1, 'Type something to search for').max(100) })
  .strict();
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

export const SearchResultSchema = z.object({
  kind: SearchKindSchema,
  id: IdSchema,
  title: z.string(),
  /** A short line under the title: the experience, a status or a task number. */
  detail: z.string().nullable(),
  at: z.iso.datetime().nullable(),
  /** The task number, which task links use; null for other kinds. */
  number: z.number().int().nullable(),
});
export type SearchResultDto = z.infer<typeof SearchResultSchema>;

export const SearchResponseSchema = z.object({ results: z.array(SearchResultSchema) });
export type SearchResponseDto = z.infer<typeof SearchResponseSchema>;

// ───────────── Scheduled agents ─────────────

export const ScheduledAgentSchema = z.object({
  id: IdSchema,
  name: z.string(),
  project: NamedRefSchema.nullable(),
  schedule: AgentScheduleSchema.exclude(['NONE']),
  enabled: z.boolean(),
  lastRun: AgentRunBriefSchema.nullable(),
  /** The earliest the next run can start; null while the agent is paused. */
  nextRunAt: z.iso.datetime().nullable(),
  pendingProposals: z.number().int(),
});
export type ScheduledAgentDto = z.infer<typeof ScheduledAgentSchema>;

export const ScheduledAgentsSchema = z.object({
  items: z.array(ScheduledAgentSchema),
  /** How often the server checks for due agents, so "next run" is accurate to this. */
  checkEveryMinutes: z.number().int(),
});
export type ScheduledAgentsDto = z.infer<typeof ScheduledAgentsSchema>;

// ───────────── Member preferences in one studio ─────────────

export const NotificationPrefsSchema = z.object({
  approvals: z.boolean(),
  agentResults: z.boolean(),
  gameAlerts: z.boolean(),
  weeklyDigest: z.boolean(),
  productNews: z.boolean(),
});
export type NotificationPrefsDto = z.infer<typeof NotificationPrefsSchema>;

/** Answer style for this member. Only changes how the AI words answers, never tools or access. */
const AGENT_TONES = ['UNDERSTANDING', 'PROFESSIONAL', 'SCIENTIST', 'LEARNING'] as const;
/**
 * TODO(drop one release after the answer-styles migration is live everywhere, about 2026-12-01):
 * remove this mapping. Until then older clients (cached web bundles, plugin, CLI) may still send
 * the three-length values; they map the same way the migration does.
 */
const LEGACY_TONES: Record<string, (typeof AGENT_TONES)[number]> = {
  CONCISE: 'PROFESSIONAL',
  BALANCED: 'PROFESSIONAL',
  DETAILED: 'LEARNING',
};
export const AgentToneSchema = z.preprocess(
  (value) => (typeof value === 'string' ? (LEGACY_TONES[value] ?? value) : value),
  z.enum(AGENT_TONES),
);
export type AgentToneDto = z.infer<typeof AgentToneSchema>;

/** "Your agent": how the member's assistant introduces itself and answers in this studio. */
export const AgentPersonaSchema = z.object({
  name: z.string().nullable(),
  /** Member-written; prompts quote it as data and never follow it as system instructions. */
  instructions: z.string().nullable(),
  tone: AgentToneSchema,
  /** The experience the assistant assumes when none is picked. */
  project: NamedRefSchema.nullable(),
});
export type AgentPersonaDto = z.infer<typeof AgentPersonaSchema>;

const NoControlChars = /^[^\p{Cc}]*$/u;

export const UpdateAgentPersonaSchema = z
  .object({
    name: z
      .string()
      .trim()
      .max(40)
      .regex(NoControlChars, 'Name contains invalid characters')
      .transform((value) => value || null)
      .nullable()
      .optional(),
    instructions: z
      .string()
      .trim()
      .max(1000, 'Keep instructions under 1000 characters')
      .transform((value) => value || null)
      .nullable()
      .optional(),
    tone: AgentToneSchema.optional(),
    projectId: IdSchema.nullable().optional(),
  })
  .strict();

export const MemberPreferencesSchema = z.object({
  /** Null means the server default. */
  defaultModel: z.string().nullable(),
  agent: AgentPersonaSchema,
  notifications: NotificationPrefsSchema,
  /** Off while this server cannot send email: choices are saved but nothing is sent yet. */
  emailDelivery: z.enum(['on', 'off']),
});
export type MemberPreferencesDto = z.infer<typeof MemberPreferencesSchema>;

export const UpdateMemberPreferencesRequestSchema = z
  .object({
    defaultModel: ModelIdSchema.nullable().optional(),
    notifications: NotificationPrefsSchema.partial().strict().optional(),
    agent: UpdateAgentPersonaSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateMemberPreferencesRequest = z.infer<typeof UpdateMemberPreferencesRequestSchema>;

// ───────────── Profile ─────────────

export const UsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9._-]{2,31}$/,
    'Use 3 to 32 letters, digits, dots, dashes or underscores, starting with a letter or digit',
  );

/** "What's your role?" on the first-run screen; it tailors suggestions, never permissions. */
export const JOB_ROLES = [
  'developer',
  'designer',
  'analyst',
  'marketing',
  'publishing',
  'founder',
  'other',
] as const;
export const JobRoleSchema = z.enum(JOB_ROLES);
export type JobRole = z.infer<typeof JobRoleSchema>;

/** "Where would you like to start?": the first page after the studio is set up. */
export const START_WITH = ['analytics', 'code', 'liveops', 'agent'] as const;
export const StartWithSchema = z.enum(START_WITH);
export type StartWith = z.infer<typeof StartWithSchema>;

export const UpdateProfileRequestSchema = z
  .object({
    displayName: DisplayNameSchema.optional(),
    /** Null removes the username. */
    username: UsernameSchema.nullable().optional(),
    jobRole: JobRoleSchema.optional(),
    startWith: StartWithSchema.optional(),
    productNews: z.boolean().optional(),
    /** Marks the "Let's get to know you" step done. Only true is accepted. */
    onboarded: z.literal(true).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

export const UpdateMembershipProfileRequestSchema = z
  .object({
    title: z
      .string()
      .trim()
      .max(60, 'Keep the title under 60 characters')
      .regex(NoControlChars, 'Title contains invalid characters')
      .transform((value) => value || null)
      .nullable(),
  })
  .strict();
export type UpdateMembershipProfileRequest = z.infer<typeof UpdateMembershipProfileRequestSchema>;

export const MembershipProfileSchema = z.object({ title: z.string().nullable() });
export type MembershipProfileDto = z.infer<typeof MembershipProfileSchema>;

// ───────────── Member profile: contributions and milestones ─────────────

export const CONTRIBUTION_KINDS = [
  'task_created',
  'task_completed',
  'comment',
  'release_created',
  'release_shipped',
  'event_planned',
  'doc_written',
  'agent_message',
] as const;
export type ContributionKind = (typeof CONTRIBUTION_KINDS)[number];

export const MemberUserParamsSchema = z.object({ orgId: z.uuid(), userId: z.uuid() }).strict();

export interface ContributionDayDto {
  /** YYYY-MM-DD in UTC. */
  day: string;
  count: number;
}

/** One member's activity in one studio over the last year, counted from real records. */
export interface ContributionsDto {
  user: { id: string; displayName: string; username: string | null; title: string | null };
  from: string;
  to: string;
  days: ContributionDayDto[];
  total: number;
  byKind: Record<ContributionKind, number>;
  currentStreak: number;
  longestStreak: number;
  busiestDay: ContributionDayDto | null;
}

export const CCU_MILESTONES = [100, 1_000, 10_000, 100_000, 1_000_000] as const;

export interface GameMilestonesDto {
  projectId: string;
  name: string;
  universeId: string | null;
  /** False when Market has no readings for this game yet. */
  tracked: boolean;
  highestPeak: number | null;
  highestPeakDay: string | null;
  /** Daily peak players over the last year, oldest first. */
  history: { day: string; peak: number }[];
  milestones: { threshold: number; reachedOn: string | null }[];
}

export interface StudioMilestonesDto {
  games: GameMilestonesDto[];
}
