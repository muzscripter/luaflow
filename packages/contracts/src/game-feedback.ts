import { z } from 'zod';
import { AnalyticsEnvironmentSchema } from './analytics-ingest.js';
import { IdSchema } from './common.js';

// ───────────── In-game player feedback (dashboard side) ─────────────
// Players write feedback in the game's own UI; the game server sends it with
// ShipLua:SubmitFeedback. Players are pseudonymous: the dashboard only ever sees a short key.

export const GameFeedbackStatusSchema = z.enum(['NEW', 'REVIEWED', 'ARCHIVED']);
export type GameFeedbackStatusDto = z.infer<typeof GameFeedbackStatusSchema>;

export const FEEDBACK_RETENTION_CHOICES = [7, 14, 30, 60, 90, 180, 365] as const;
export const DEFAULT_FEEDBACK_RETENTION_DAYS = 30;

export const GameFeedbackQuerySchema = z
  .object({
    status: GameFeedbackStatusSchema.default('NEW'),
    category: z.string().min(1).max(40).optional(),
    environment: AnalyticsEnvironmentSchema.optional(),
    /** Only items older than this id (UUIDv7, so ordered), for "Show more". */
    before: IdSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type GameFeedbackQuery = z.infer<typeof GameFeedbackQuerySchema>;

export const GameFeedbackItemSchema = z.object({
  id: IdSchema,
  status: GameFeedbackStatusSchema,
  environment: AnalyticsEnvironmentSchema,
  category: z.string(),
  rating: z.number().int().nullable(),
  body: z.string(),
  /** First 8 characters of the pseudonymous player key, enough to group one player's notes. */
  player: z.string(),
  build: z.string().nullable(),
  placeVersion: z.number().int().nullable(),
  platform: z.string().nullable(),
  country: z.string().nullable(),
  properties: z.record(z.string(), z.unknown()).nullable(),
  occurredAt: z.iso.datetime(),
  receivedAt: z.iso.datetime(),
  /** When the retention policy deletes it. */
  deletesAt: z.iso.datetime(),
});
export type GameFeedbackItemDto = z.infer<typeof GameFeedbackItemSchema>;

export const GameFeedbackListSchema = z.object({
  items: z.array(GameFeedbackItemSchema),
  hasMore: z.boolean(),
  counts: z.object({
    NEW: z.number().int(),
    REVIEWED: z.number().int(),
    ARCHIVED: z.number().int(),
  }),
  /** Categories with items in the selected status, most used first. */
  categories: z.array(z.object({ category: z.string(), count: z.number().int() })),
  /** Average rating of LIVE items in the last 30 days, when any were rated. */
  averageRating: z.number().nullable(),
  retentionDays: z.number().int(),
});
export type GameFeedbackListDto = z.infer<typeof GameFeedbackListSchema>;

export const GameFeedbackParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, feedbackId: IdSchema })
  .strict();

export const UpdateGameFeedbackSchema = z.object({ status: GameFeedbackStatusSchema }).strict();
export type UpdateGameFeedback = z.infer<typeof UpdateGameFeedbackSchema>;

export const GameFeedbackSettingsSchema = z
  .object({
    retentionDays: z
      .number()
      .int()
      .refine(
        (days) => (FEEDBACK_RETENTION_CHOICES as readonly number[]).includes(days),
        'Pick 7, 14, 30, 60, 90, 180 or 365 days',
      ),
  })
  .strict();
export type GameFeedbackSettings = z.infer<typeof GameFeedbackSettingsSchema>;

/** What players keep saying in the last N days of live feedback, counted, never interpreted. */
export const GameFeedbackThemesQuerySchema = z
  .object({ days: z.coerce.number().int().min(1).max(90).default(30) })
  .strict();
export type GameFeedbackThemesQuery = z.infer<typeof GameFeedbackThemesQuerySchema>;

export const GameFeedbackThemesSchema = z.object({
  days: z.number().int(),
  total: z.number().int(),
  averageRating: z.number().nullable(),
  categories: z.array(
    z.object({
      category: z.string(),
      count: z.number().int(),
      averageRating: z.number().nullable(),
    }),
  ),
  /** Words and two-word phrases mentioned in at least two items, most common first. */
  terms: z.array(
    z.object({
      term: z.string(),
      count: z.number().int(),
      averageRating: z.number().nullable(),
      example: z.string(),
    }),
  ),
  /** Newest items, shortened, for reading the themes in context. Player-written text. */
  recent: z.array(
    z.object({
      category: z.string(),
      rating: z.number().int().nullable(),
      body: z.string(),
      occurredAt: z.iso.datetime(),
    }),
  ),
});
export type GameFeedbackThemesDto = z.infer<typeof GameFeedbackThemesSchema>;
