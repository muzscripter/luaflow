import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── Docs: game design documents, case studies, postmortems and notes ─────────────

export const DOC_KINDS = ['DESIGN', 'CASE_STUDY', 'POSTMORTEM', 'NOTES'] as const;
export const DocKindSchema = z.enum(DOC_KINDS);
export type DocKind = z.infer<typeof DocKindSchema>;

export const DOC_BODY_MAX = 100_000;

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
  /** The first words of the body, for lists. */
  excerpt: z.string(),
  updatedBy: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});
export type DocSummaryDto = z.infer<typeof DocSummarySchema>;

export const DocSchema = DocSummarySchema.extend({
  body: z.string(),
  createdAt: z.iso.datetime(),
  /** Whether this member may edit and archive it. */
  canEdit: z.boolean(),
});
export type DocDto = z.infer<typeof DocSchema>;

export const DocParamsSchema = z.object({ orgId: IdSchema, docId: IdSchema }).strict();

export const ListDocsQuerySchema = z
  .object({ projectId: IdSchema.optional(), kind: DocKindSchema.optional() })
  .strict();
export type ListDocsQuery = z.infer<typeof ListDocsQuerySchema>;

export const CreateDocRequestSchema = z
  .object({
    kind: DocKindSchema,
    title: DocTitleSchema,
    body: DocBodySchema.default(''),
    projectId: IdSchema.nullable().default(null),
  })
  .strict();
export type CreateDocRequest = z.input<typeof CreateDocRequestSchema>;

export const UpdateDocRequestSchema = z
  .object({
    kind: DocKindSchema.optional(),
    title: DocTitleSchema.optional(),
    body: DocBodySchema.optional(),
    projectId: IdSchema.nullable().optional(),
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
