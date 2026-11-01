import { z } from 'zod';
import { IdSchema } from './common.js';

// Trust and feedback: in-app reports from signed-in people, the public list of known issues, and
// announcements. Known issues and announcements are written by the shipLua team (platform admins).

const PlainLine = (max: number, message: string) =>
  z
    .string()
    .trim()
    .min(1, message)
    .max(max)
    .regex(/^[^\p{Cc}]+$/u, 'Remove control characters');

const PlainText = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .min(min, message)
    .max(max)
    // Newlines and tabs are fine in long text; other control characters are not.
    .refine((value) => !/[^\P{Cc}\t\n\r]/u.test(value), 'Remove control characters');

/** Only https links (or http on localhost in development) are shown as links. */
const SafeUrl = z
  .url({ protocol: /^https?$/ })
  .max(500)
  .refine((value) => value.startsWith('https://') || value.startsWith('http://localhost'), {
    message: 'Use an https link',
  });

// ───────────── Reports ─────────────

export const KnownIssueStatusSchema = z.enum([
  'INVESTIGATING',
  'IDENTIFIED',
  'FIXING',
  'MONITORING',
  'RESOLVED',
]);
export type KnownIssueStatusDto = z.infer<typeof KnownIssueStatusSchema>;

export const ReportKindSchema = z.enum(['BUG', 'FEEDBACK', 'IDEA']);
export type ReportKindDto = z.infer<typeof ReportKindSchema>;

export const ReportStatusSchema = z.enum([
  'NEW',
  'TRIAGED',
  'PLANNED',
  'FIXED',
  'WONT_FIX',
  'DUPLICATE',
]);
export type ReportStatusDto = z.infer<typeof ReportStatusSchema>;

export const CreateReportRequestSchema = z
  .object({
    kind: ReportKindSchema,
    title: PlainLine(140, 'Give it a short title'),
    details: PlainText(10, 5000, 'Tell us a little more (10 characters or more)'),
    /** The dashboard path the person was on, e.g. /app/my-studio/releases. Never a full URL. */
    page: z
      .string()
      .max(300)
      .regex(/^\/[\w\-./[\]]*$/, 'Page must be a path')
      .optional(),
    /** Studio the person was in, if any. Kept only when they are a member. */
    orgId: IdSchema.optional(),
    /** Lets the team reply by email. Off by default. */
    allowContact: z.boolean().default(false),
  })
  .strict();
export type CreateReportRequest = z.infer<typeof CreateReportRequestSchema>;

export const KnownIssueRefSchema = z.object({
  id: IdSchema,
  title: z.string(),
  status: KnownIssueStatusSchema,
});

export const MyReportSchema = z.object({
  id: IdSchema,
  kind: ReportKindSchema,
  title: z.string(),
  status: ReportStatusSchema,
  /** The team's public reply to the reporter, if any. */
  reply: z.string().nullable(),
  knownIssue: KnownIssueRefSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type MyReportDto = z.infer<typeof MyReportSchema>;

export const MyReportsResponseSchema = z.object({ items: z.array(MyReportSchema) });
export type MyReportsResponse = z.infer<typeof MyReportsResponseSchema>;

// ───────────── Known issues ─────────────

export const KnownIssueAreaSchema = z.enum([
  'DASHBOARD',
  'AI',
  'STUDIO_PLUGIN',
  'ROBLOX_CONNECTION',
  'INSIGHTS',
  'GUARDIAN',
  'BILLING',
  'SIGN_IN',
  'WEBSITE',
  'OTHER',
]);
export type KnownIssueAreaDto = z.infer<typeof KnownIssueAreaSchema>;

export const KnownIssueSchema = z.object({
  id: IdSchema,
  title: z.string(),
  summary: z.string(),
  /** What people can do until it is fixed; null when there is nothing to suggest. */
  workaround: z.string().nullable(),
  status: KnownIssueStatusSchema,
  area: KnownIssueAreaSchema,
  /** Signed-in people who said they are affected (includes linked reports). */
  affectedCount: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  resolvedAt: z.iso.datetime().nullable(),
});
export type KnownIssueDto = z.infer<typeof KnownIssueSchema>;

/** Signed-in view adds whether this person said they are affected. */
export const KnownIssueForUserSchema = KnownIssueSchema.extend({ affectedByMe: z.boolean() });
export type KnownIssueForUserDto = z.infer<typeof KnownIssueForUserSchema>;

export const KnownIssueWriteSchema = z
  .object({
    title: PlainLine(140, 'Give the issue a title'),
    summary: PlainText(10, 2000, 'Describe what people see (10 characters or more)'),
    workaround: PlainText(0, 1000, '')
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .optional(),
    status: KnownIssueStatusSchema,
    area: KnownIssueAreaSchema,
    /** Hidden issues are kept for the team but not shown publicly. */
    published: z.boolean().default(true),
  })
  .strict();
export type KnownIssueWrite = z.input<typeof KnownIssueWriteSchema>;
export type KnownIssueWriteParsed = z.output<typeof KnownIssueWriteSchema>;

export const AffectedRequestSchema = z.object({ affected: z.boolean() }).strict();
export type AffectedRequest = z.infer<typeof AffectedRequestSchema>;

// ───────────── Announcements ─────────────

export const AnnouncementLevelSchema = z.enum(['NEW', 'INFO', 'MAINTENANCE', 'INCIDENT']);
export type AnnouncementLevelDto = z.infer<typeof AnnouncementLevelSchema>;

/** PUBLIC shows on the website and dashboard; SIGNED_IN only in the dashboard. */
export const AnnouncementAudienceSchema = z.enum(['PUBLIC', 'SIGNED_IN']);
export type AnnouncementAudienceDto = z.infer<typeof AnnouncementAudienceSchema>;

export const AnnouncementSchema = z.object({
  id: IdSchema,
  title: z.string(),
  body: z.string(),
  level: AnnouncementLevelSchema,
  audience: AnnouncementAudienceSchema,
  linkUrl: z.string().nullable(),
  linkLabel: z.string().nullable(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().nullable(),
});
export type AnnouncementDto = z.infer<typeof AnnouncementSchema>;

export const AnnouncementWriteSchema = z
  .object({
    title: PlainLine(120, 'Give the announcement a title'),
    body: PlainText(1, 1000, 'Write a short message'),
    level: AnnouncementLevelSchema,
    audience: AnnouncementAudienceSchema,
    linkUrl: SafeUrl.nullable().optional(),
    linkLabel: PlainLine(40, 'Add link text').nullable().optional(),
    startsAt: z.iso.datetime().optional(),
    endsAt: z.iso.datetime().nullable().optional(),
  })
  .strict()
  .refine((value) => !value.endsAt || !value.startsAt || value.endsAt > value.startsAt, {
    message: 'End time must be after the start time',
    path: ['endsAt'],
  })
  .refine((value) => !value.linkUrl === !value.linkLabel, {
    message: 'Add both a link and its text, or neither',
    path: ['linkLabel'],
  });
export type AnnouncementWrite = z.input<typeof AnnouncementWriteSchema>;
export type AnnouncementWriteParsed = z.output<typeof AnnouncementWriteSchema>;

export const AnnouncementsResponseSchema = z.object({ items: z.array(AnnouncementSchema) });
export type AnnouncementsResponse = z.infer<typeof AnnouncementsResponseSchema>;

// ───────────── Public status ─────────────

export const PublicStatusResponseSchema = z.object({
  /** Issues not yet resolved, newest first. */
  open: z.array(KnownIssueSchema),
  /** Resolved in the last 30 days. */
  recentlyResolved: z.array(KnownIssueSchema),
  announcements: z.array(AnnouncementSchema),
  updatedAt: z.iso.datetime(),
});
export type PublicStatusResponse = z.infer<typeof PublicStatusResponseSchema>;

export const KnownIssuesForUserResponseSchema = z.object({
  open: z.array(KnownIssueForUserSchema),
  recentlyResolved: z.array(KnownIssueForUserSchema),
});
export type KnownIssuesForUserResponse = z.infer<typeof KnownIssuesForUserResponseSchema>;

// ───────────── Team triage ─────────────

export const AdminReportSchema = z.object({
  id: IdSchema,
  kind: ReportKindSchema,
  title: z.string(),
  details: z.string(),
  page: z.string().nullable(),
  status: ReportStatusSchema,
  reply: z.string().nullable(),
  /** Private note for the team. Never shown to the reporter. */
  teamNote: z.string().nullable(),
  /** Short browser summary, e.g. "Chrome 142 on Windows". */
  browser: z.string().nullable(),
  reporter: z.object({
    userId: IdSchema,
    displayName: z.string(),
    /** Present only when the reporter allowed the team to contact them. */
    email: z.string().nullable(),
  }),
  studio: z.object({ id: IdSchema, name: z.string(), slug: z.string() }).nullable(),
  knownIssue: KnownIssueRefSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AdminReportDto = z.infer<typeof AdminReportSchema>;

export const AdminReportsQuerySchema = z
  .object({
    status: ReportStatusSchema.optional(),
    kind: ReportKindSchema.optional(),
    /** "open" = NEW, TRIAGED or PLANNED. */
    view: z.enum(['open', 'closed', 'all']).default('open'),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type AdminReportsQuery = z.infer<typeof AdminReportsQuerySchema>;

export const AdminReportUpdateSchema = z
  .object({
    status: ReportStatusSchema.optional(),
    reply: PlainText(0, 2000, '')
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .optional(),
    teamNote: PlainText(0, 2000, '')
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .optional(),
    knownIssueId: IdSchema.nullable().optional(),
  })
  .strict();
export type AdminReportUpdate = z.input<typeof AdminReportUpdateSchema>;
export type AdminReportUpdateParsed = z.output<typeof AdminReportUpdateSchema>;

export const AdminKnownIssueSchema = KnownIssueSchema.extend({
  published: z.boolean(),
  reportCount: z.number().int().nonnegative(),
});
export type AdminKnownIssueDto = z.infer<typeof AdminKnownIssueSchema>;

export const AdminTrustOverviewSchema = z.object({
  reports: z.array(AdminReportSchema),
  counts: z.object({ new: z.number().int(), open: z.number().int(), total: z.number().int() }),
  knownIssues: z.array(AdminKnownIssueSchema),
  announcements: z.array(AnnouncementSchema.extend({ active: z.boolean() })),
});
export type AdminTrustOverview = z.infer<typeof AdminTrustOverviewSchema>;

export const TrustIdParamsSchema = z.object({ id: IdSchema }).strict();

// ───────────── Inbox ─────────────

export const InboxKindSchema = z.enum([
  'WELCOME',
  'ANNOUNCEMENT',
  'REPORT',
  'INVITATION',
  /** A task someone else assigned to you, in one of your studios. */
  'ASSIGNED',
  /** A game number moved far from its usual range, with what happened around it. */
  'ALERT',
  /** Credits or a plan the team or a gift added. */
  'GIFT',
  /** A note from the shipLua team to this person. */
  'ADMIN',
  /** shipLua found a game: in Roblox Studio, through an AI tool, or from a Roblox connection. */
  'GAME',
  /** The morning summary: Brain's Today / Tomorrow plan for one game. */
  'BRIEF',
]);
export type InboxKindDto = z.infer<typeof InboxKindSchema>;

/** Places in the dashboard an inbox item can point to; the web app turns them into links. */
export const InboxTargetSchema = z.enum([
  'integrations',
  'settings',
  'team',
  'ai',
  'help',
  'changelog',
  'status',
]);
export type InboxTargetDto = z.infer<typeof InboxTargetSchema>;

export const InboxItemSchema = z.object({
  /** Stable key for read state, e.g. "announcement:<id>". */
  key: z.string(),
  kind: InboxKindSchema,
  title: z.string(),
  /** Short line under the title in the list. */
  preview: z.string(),
  /** Plain-text paragraphs. Never HTML. */
  body: z.array(z.string()),
  /** Bullet list of changes (changelog entries). */
  bullets: z.array(z.object({ tag: z.string(), text: z.string() })),
  /** Steps with a place to go (the welcome message). */
  actions: z.array(
    z.object({ label: z.string(), description: z.string(), target: InboxTargetSchema }),
  ),
  /** An outside link, for announcements that carry one. */
  link: z.object({ url: z.string(), label: z.string() }).nullable(),
  level: AnnouncementLevelSchema.nullable(),
  from: z.string(),
  /** In-app page this item is about, e.g. "/app/studio/tasks?task=12". */
  path: z
    .string()
    .regex(/^\/app\/[\w./?=&-]+$/)
    .nullable(),
  /** A prepared question the AI can investigate, in the studio and game the item is about. */
  ask: z
    .object({ orgId: z.uuid(), projectId: z.uuid(), question: z.string().max(1000) })
    .nullable(),
  createdAt: z.iso.datetime(),
  read: z.boolean(),
  archived: z.boolean(),
});
export type InboxItemDto = z.infer<typeof InboxItemSchema>;

export const InboxResponseSchema = z.object({
  items: z.array(InboxItemSchema),
  unread: z.number().int().nonnegative(),
});
export type InboxResponse = z.infer<typeof InboxResponseSchema>;

const InboxKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z]+(:[\w.-]+)*$/);

export const InboxMarkRequestSchema = z
  .object({
    keys: z.array(InboxKeySchema).min(1).max(100),
    read: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine((value) => value.read !== undefined || value.archived !== undefined, {
    message: 'Say whether to mark read or archived',
  });
export type InboxMarkRequest = z.infer<typeof InboxMarkRequestSchema>;

/** Product release notes. Read state is separate from the inbox so it does not affect the badge. */
export const WhatsNewItemSchema = z.object({
  id: z.string(),
  date: z.string(),
  title: z.string(),
  summary: z.string(),
  changes: z.array(z.object({ tag: z.string(), text: z.string() })),
  createdAt: z.iso.datetime(),
  read: z.boolean(),
});
export type WhatsNewItem = z.infer<typeof WhatsNewItemSchema>;

export const WhatsNewResponseSchema = z.object({
  items: z.array(WhatsNewItemSchema),
  unread: z.number().int().nonnegative(),
});
export type WhatsNewResponse = z.infer<typeof WhatsNewResponseSchema>;
