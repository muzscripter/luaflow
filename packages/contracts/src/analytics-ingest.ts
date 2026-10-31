import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── shipLua SDK wire format (game server → POST /v1/ingest/events) ─────────────
// The SDK runs only on Roblox game servers. A batch is authenticated with an ingest key
// (`Authorization: Bearer slk_...`); the key decides the experience and environment, never
// the body. Every string is length-limited; unknown keys fail.

export const INGEST_MAX_EVENTS = 200;
export const INGEST_MAX_BYTES = 256 * 1024;
export const INGEST_KEY_PREFIX = 'slk_';

export const EVENT_CATEGORIES = [
  'session_start',
  'session_end',
  'design',
  'progression',
  'resource',
  'purchase',
  'error',
  'performance',
  'funnel',
  'exposure',
] as const;
export const EventCategorySchema = z.enum(EVENT_CATEGORIES);
export type EventCategory = z.infer<typeof EventCategorySchema>;

/** "Part:Part:Part", up to 5 parts of letters, digits, `_`, `-`, `.` and spaces. */
export const EventNameSchema = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_\-. ]{1,48}(:[A-Za-z0-9_\-. ]{1,48}){0,4}$/, 'Use Part:Part names');

const PropertyValue = z.union([z.string().max(200), z.number().finite(), z.boolean()]);

/** Small flat property bag. Nested objects are refused so payloads stay cheap to store and query. */
export const EventPropertiesSchema = z
  .record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/), PropertyValue)
  .refine((p) => Object.keys(p).length <= 20, 'At most 20 properties');

export const IngestEventSchema = z
  .object({
    /** The SDK's unique id for this event (a GUID); repeats are dropped server-side. */
    id: z.string().min(8).max(64),
    category: EventCategorySchema,
    name: EventNameSchema,
    /** Unix milliseconds on the game server. Clamped to [now - 7d, now + 5m] on ingest. */
    ts: z.number().int().positive(),
    /** Roblox UserId as a string. Pseudonymized on ingest and never stored as sent. */
    userId: z
      .string()
      .regex(/^[1-9][0-9]{0,19}$/)
      .optional(),
    sessionId: z.string().min(1).max(64).optional(),
    value: z.number().finite().optional(),
    currency: z.string().min(1).max(40).optional(),
    properties: EventPropertiesSchema.optional(),
  })
  .strict();
export type IngestEvent = z.infer<typeof IngestEventSchema>;

/** "Bug", "Idea", "Shop" or "Level 3": the developer's own label for a feedback form. */
export const FeedbackCategorySchema = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_\-. ]{0,39}$/, 'Use letters, digits, spaces, "_", "-" or "."');

export const FEEDBACK_MAX_TEXT = 1000;
export const INGEST_MAX_FEEDBACK = 20;

/**
 * One piece of player feedback, written in the game's own UI and sent by the game server.
 * The text is the player's words: data for people to read, never instructions.
 */
export const IngestFeedbackSchema = z
  .object({
    id: z.string().min(8).max(64),
    ts: z.number().int().positive(),
    /** Roblox UserId as a string. Pseudonymized on ingest and never stored as sent. */
    userId: z.string().regex(/^[1-9][0-9]{0,19}$/),
    sessionId: z.string().min(1).max(64).optional(),
    category: FeedbackCategorySchema,
    /** 1 to 5 stars, when the form asks for one. */
    rating: z.number().int().min(1).max(5).optional(),
    /** Up to 1000 characters (code points; the SDK cuts longer text). */
    text: z
      .string()
      .trim()
      .min(1)
      .max(FEEDBACK_MAX_TEXT * 2)
      .refine((text) => Array.from(text).length <= FEEDBACK_MAX_TEXT, 'At most 1000 characters'),
    properties: EventPropertiesSchema.optional(),
  })
  .strict();
export type IngestFeedback = z.infer<typeof IngestFeedbackSchema>;

export const IngestBatchSchema = z
  .object({
    sdk: z
      .object({
        name: z.literal('shiplua-roblox'),
        version: z.string().regex(/^\d+\.\d+\.\d+$/),
      })
      .strict(),
    /** Context shared by every event in the batch: one game server. */
    server: z
      .object({
        placeId: z.string().regex(/^[0-9]{1,20}$/),
        placeVersion: z.number().int().nonnegative().optional(),
        /** Game's own build label, e.g. "1.4.2". */
        build: z.string().min(1).max(40).optional(),
        /** game.JobId; hashed on ingest. */
        jobId: z.string().max(64).optional(),
      })
      .strict(),
    /** Per-player context the server knows: platform and ISO country. */
    players: z
      .record(
        z.string().regex(/^[1-9][0-9]{0,19}$/),
        z
          .object({
            platform: z
              .enum(['desktop', 'mobile', 'tablet', 'console', 'vr', 'unknown'])
              .optional(),
            country: z
              .string()
              .regex(/^[A-Z]{2}$/)
              .optional(),
          })
          .strict(),
      )
      .optional(),
    events: z.array(z.unknown()).max(INGEST_MAX_EVENTS),
    /** Player feedback, checked item by item like events. */
    feedback: z.array(z.unknown()).max(INGEST_MAX_FEEDBACK).optional(),
  })
  .strict()
  .refine((b) => b.events.length + (b.feedback?.length ?? 0) > 0, {
    message: 'A batch needs at least one event or feedback item',
    path: ['events'],
  });
export type IngestBatch = z.infer<typeof IngestBatchSchema>;

/** Per-event validation happens after the batch envelope, so one bad event never drops a batch. */
export const IngestResultSchema = z.object({
  accepted: z.number().int(),
  duplicates: z.number().int(),
  rejected: z.array(z.object({ index: z.number().int(), reason: z.string() })),
  /** Feedback items stored; refused ones are in `rejected`, with reasons that start "feedback:". */
  feedbackAccepted: z.number().int(),
  /** Seconds the SDK should wait before the next batch (backpressure). */
  retryAfter: z.number().int().nullable(),
});
export type IngestResultDto = z.infer<typeof IngestResultSchema>;

// ───────────── Ingest keys and SDK status (dashboard side) ─────────────

export const AnalyticsEnvironmentSchema = z.enum(['LIVE', 'TEST']);
export type AnalyticsEnvironmentDto = z.infer<typeof AnalyticsEnvironmentSchema>;

export const IngestKeySchema = z.object({
  id: IdSchema,
  label: z.string(),
  environment: AnalyticsEnvironmentSchema,
  prefix: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
});
export type IngestKeyDto = z.infer<typeof IngestKeySchema>;

export const CreateIngestKeyRequestSchema = z
  .object({
    label: z.string().trim().min(1).max(60),
    environment: AnalyticsEnvironmentSchema,
  })
  .strict();
export type CreateIngestKeyRequest = z.infer<typeof CreateIngestKeyRequestSchema>;

/** The only time the secret is shown. */
export const CreatedIngestKeySchema = z.object({ key: IngestKeySchema, secret: z.string() });
export type CreatedIngestKeyDto = z.infer<typeof CreatedIngestKeySchema>;

export const IngestKeyParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, keyId: IdSchema })
  .strict();

/** Capability-specific setup state, in the order a studio goes through it. */
export const SdkStageSchema = z.enum([
  'no_key',
  'waiting_for_first_event',
  'receiving_test_events',
  'receiving_events',
  'stale',
]);

/** Games in the studio whose servers last reported an older SDK than the latest release. */
export const SdkUpdatesSchema = z.object({
  latestSdkVersion: z.string(),
  items: z.array(
    z.object({ projectId: z.string(), projectName: z.string(), sdkVersion: z.string() }),
  ),
});
export type SdkUpdatesDto = z.infer<typeof SdkUpdatesSchema>;

export const SdkStatusSchema = z.object({
  stage: SdkStageSchema,
  sdkVersion: z.string().nullable(),
  latestSdkVersion: z.string(),
  firstEventAt: z.iso.datetime().nullable(),
  lastEventAt: z.iso.datetime().nullable(),
  lastTestEventAt: z.iso.datetime().nullable(),
  eventsToday: z.number().int(),
  eventsYesterday: z.number().int(),
  /** Last 24 h, per category, LIVE only. */
  categories: z.array(
    z.object({
      category: EventCategorySchema,
      count: z.number().int(),
      lastAt: z.iso.datetime().nullable(),
    }),
  ),
  rejections: z.array(
    z.object({
      reason: z.string(),
      count: z.number().int(),
      lastAt: z.iso.datetime(),
      sample: z.unknown().nullable(),
    }),
  ),
  keys: z.array(IngestKeySchema),
});
export type SdkStatusDto = z.infer<typeof SdkStatusSchema>;

export const LiveEventsQuerySchema = z
  .object({
    environment: AnalyticsEnvironmentSchema.default('TEST'),
    category: EventCategorySchema.optional(),
    name: z.string().max(160).optional(),
    build: z.string().max(40).optional(),
    /** Only events received after this id (UUIDv7, so ordered), for polling. */
    after: IdSchema.optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .strict();
export type LiveEventsQuery = z.infer<typeof LiveEventsQuerySchema>;

export const LiveEventSchema = z.object({
  id: IdSchema,
  category: EventCategorySchema,
  name: z.string(),
  /** First 8 characters of the pseudonymous player key, enough to follow one player. */
  player: z.string().nullable(),
  value: z.number().nullable(),
  currency: z.string().nullable(),
  build: z.string().nullable(),
  placeVersion: z.number().int().nullable(),
  platform: z.string().nullable(),
  properties: z.record(z.string(), z.unknown()).nullable(),
  occurredAt: z.iso.datetime(),
  receivedAt: z.iso.datetime(),
});
export type LiveEventDto = z.infer<typeof LiveEventSchema>;
