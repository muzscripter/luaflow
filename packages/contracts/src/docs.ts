import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── Docs: game design documents, case studies, postmortems and notes ─────────────

export const DOC_KINDS = [
  'DESIGN',
  'SPEC',
  'PLAN',
  'REPORT',
  'CASE_STUDY',
  'POSTMORTEM',
  'NOTES',
] as const;
export const DocKindSchema = z.enum(DOC_KINDS);
export type DocKind = z.infer<typeof DocKindSchema>;

export const DOC_BODY_MAX = 100_000;

const EXCERPT_LENGTH = 160;

/** The first words of a doc, without heading marks, for lists, cards and search. */
export function docExcerpt(body: string): string {
  const text = body
    .replace(/^#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH - 1)}…` : text;
}

/** A doc as a card in a conversation: what the answer wrote or the member attached. */
export const DocLinkSchema = z.object({
  id: IdSchema,
  title: z.string(),
  kind: DocKindSchema,
  excerpt: z.string(),
});
export type DocLinkDto = z.infer<typeof DocLinkSchema>;

const NoControlChars = /^[^\p{Cc}]*$/u;
/** Control characters other than tab and line breaks, which a doc body may hold. */
const BodyControlChar = /[^\P{Cc}\t\n\r]/u;

const DocTitleSchema = z
  .string()
  .trim()
  .min(1, 'Give the doc a title')
  .max(120, 'Keep the title under 120 characters')
  .regex(NoControlChars, 'Title contains invalid characters');

const DocBodySchema = z
  .string()
  .max(DOC_BODY_MAX, 'Docs can be up to 100,000 characters')
  .refine((value) => !BodyControlChar.test(value), 'The doc contains invalid characters');

const NamedRefSchema = z.object({ id: IdSchema, name: z.string() });

export const DocSummarySchema = z.object({
  id: IdSchema,
  kind: DocKindSchema,
  title: z.string(),
  project: NamedRefSchema.nullable(),
  /** The update or LiveOps event the doc is about. */
  release: NamedRefSchema.nullable(),
  event: NamedRefSchema.nullable(),
  /** Set when the AI wrote it: the conversation it came from, if the member can still open it. */
  conversation: z.object({ id: IdSchema, title: z.string().nullable() }).nullable(),
  /** True when the AI wrote it. */
  fromAi: z.boolean(),
  /** The first words of the body, for lists. */
  excerpt: z.string(),
  updatedBy: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});
export type DocSummaryDto = z.infer<typeof DocSummarySchema>;

export const DocSchema = DocSummarySchema.extend({
  body: z.string(),
  createdAt: z.iso.datetime(),
  /** Tasks that carry the doc out. */
  tasks: z.array(
    z.object({ id: IdSchema, number: z.number().int(), title: z.string(), status: z.string() }),
  ),
  /** Whether this member may edit and archive it. */
  canEdit: z.boolean(),
});
export type DocDto = z.infer<typeof DocSchema>;

export const DocParamsSchema = z.object({ orgId: IdSchema, docId: IdSchema }).strict();

export const ListDocsQuerySchema = z
  .object({
    projectId: IdSchema.optional(),
    kind: DocKindSchema.optional(),
    releaseId: IdSchema.optional(),
    eventId: IdSchema.optional(),
    conversationId: IdSchema.optional(),
  })
  .strict();
export type ListDocsQuery = z.infer<typeof ListDocsQuerySchema>;

export const CreateDocRequestSchema = z
  .object({
    kind: DocKindSchema,
    title: DocTitleSchema,
    body: DocBodySchema.default(''),
    projectId: IdSchema.nullable().default(null),
    releaseId: IdSchema.nullable().default(null),
    eventId: IdSchema.nullable().default(null),
  })
  .strict();
export type CreateDocRequest = z.input<typeof CreateDocRequestSchema>;

/**
 * "Write it for me": the AI drafts a doc from a short prompt and saves it to the Library. The
 * member reviews and edits it there; it is marked as written by AI.
 */
export const GenerateDocRequestSchema = z
  .object({
    prompt: z.string().trim().min(3, 'Say what the doc should cover').max(1000),
    /** Optional notes the AI should build on, such as decisions already made. */
    summary: z.string().trim().max(3000).optional(),
    kind: DocKindSchema.optional(),
    projectId: IdSchema.optional(),
    releaseId: IdSchema.optional(),
    eventId: IdSchema.optional(),
  })
  .strict();
export type GenerateDocRequest = z.infer<typeof GenerateDocRequestSchema>;

/** A doc the AI was asked to write: the conversation that writes it. */
export const GenerateDocResponseSchema = z.object({ conversationId: IdSchema });
export type GenerateDocResponseDto = z.infer<typeof GenerateDocResponseSchema>;

export const UpdateDocRequestSchema = z
  .object({
    kind: DocKindSchema.optional(),
    title: DocTitleSchema.optional(),
    body: DocBodySchema.optional(),
    projectId: IdSchema.nullable().optional(),
    releaseId: IdSchema.nullable().optional(),
    eventId: IdSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateDocRequest = z.infer<typeof UpdateDocRequestSchema>;

// ───────────── Templates ─────────────

export interface DocTemplate {
  key: string;
  kind: DocKind;
  name: string;
  description: string;
  title: string;
  body: string;
}

/** Starting points. They are plain text the member edits; nothing in them runs. */
export const DOC_TEMPLATES: readonly DocTemplate[] = [
  {
    key: 'game-design',
    kind: 'DESIGN',
    name: 'Game design document',
    description: 'The pitch, core loop, progression and monetization in one place.',
    title: 'Game design document',
    body: `# Pitch
One or two sentences a player would understand.

# Players
Who it is for, and what they play today.

# Core loop
1. What the player does every minute
2. What they earn from it
3. What they spend it on

# Progression
How a player grows from their first session to their hundredth.

# Monetization
Game passes, developer products, and what each one gives.

# Social
How players play together, invite friends, or compete.

# Launch plan
What ships first, and what waits for later updates.

# Open questions
- `,
  },
  {
    key: 'feature-spec',
    kind: 'DESIGN',
    name: 'Feature spec',
    description: 'One feature: the problem, how it works and how you will know it worked.',
    title: 'Feature spec',
    body: `# Problem
What players struggle with today.

# How it works
Step by step, from the player's side.

# Out of scope
-

# Success
The metric that should move, and by how much.

# Rollout
Who gets it first and how you roll back.`,
  },
  {
    key: 'case-study',
    kind: 'CASE_STUDY',
    name: 'Case study',
    description: 'What another experience did, what happened and what you can borrow.',
    title: 'Case study',
    body: `# Experience
Name, genre and size.

# What they did
The change, event or system worth studying.

# What happened
Numbers you trust, and where they come from.

# Why it worked (or didn't)

# What we can borrow
- `,
  },
  {
    key: 'update-postmortem',
    kind: 'POSTMORTEM',
    name: 'Update postmortem',
    description: 'After an update: what shipped, what the numbers did and what to change.',
    title: 'Update postmortem',
    body: `# What shipped

# What we expected

# What happened
Players, retention, crash rate and revenue before and after.

# What went well
-

# What went wrong
-

# What we change next time
- `,
  },
  {
    key: 'blank',
    kind: 'NOTES',
    name: 'Blank doc',
    description: 'Start from nothing.',
    title: 'Untitled doc',
    body: '',
  },
];
