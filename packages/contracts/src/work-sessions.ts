import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── Work log ─────────────
//
// A coding agent's log of what it does for its owner: the goal, notes as it goes and what is left.
// Agents write it directly over MCP. What is left becomes tasks only when the owner clicks "Make
// tasks", or turns on "Always allow".

export const WORK_LOG_LIMITS = { notes: 50, remaining: 30, perUser: 200 } as const;

export const WorkSessionStatusSchema = z.enum(['active', 'paused', 'done', 'archived']);
export type WorkSessionStatusDto = z.infer<typeof WorkSessionStatusSchema>;

export const WorkNoteSchema = z.object({ at: z.iso.datetime(), text: z.string() });
export type WorkNoteDto = z.infer<typeof WorkNoteSchema>;

/** Something left to do. `id` is short ("1", "2") so an agent can mark it done. */
export const WorkItemSchema = z.object({
  id: z.string(),
  text: z.string(),
  done: z.boolean(),
  /** The task made from it, once someone (or "Always allow") made one. */
  taskId: IdSchema.nullable(),
  taskNumber: z.number().int().nullable(),
});
export type WorkItemDto = z.infer<typeof WorkItemSchema>;

const Ref = z.object({ id: IdSchema, name: z.string() });

export const WorkSessionSchema = z.object({
  id: IdSchema,
  title: z.string(),
  goal: z.string().nullable(),
  targetUpdate: z.string().nullable(),
  status: WorkSessionStatusSchema,
  project: Ref.nullable(),
  release: Ref.nullable(),
  /** The AI tool that keeps the log, e.g. "Claude Code on my laptop". */
  source: z.string(),
  notes: z.array(WorkNoteSchema),
  remaining: z.array(WorkItemSchema),
  lastActivityAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});
export type WorkSessionDto = z.infer<typeof WorkSessionSchema>;

export const WorkSessionListSchema = z.object({
  items: z.array(WorkSessionSchema),
  autoTasks: z.boolean(),
});
export type WorkSessionListDto = z.infer<typeof WorkSessionListSchema>;

const ItemTextSchema = z.string().trim().min(1).max(200);
const TitleSchema = z.string().trim().min(1, 'Give the work a title').max(200);

/** MCP: start logging a piece of work. */
export const StartWorkSchema = z
  .object({
    title: TitleSchema,
    goal: z.string().trim().max(2000).optional(),
    projectId: IdSchema.optional(),
    releaseId: IdSchema.optional(),
    targetUpdate: z.string().trim().min(1).max(100).optional(),
    remaining: z.array(ItemTextSchema).max(WORK_LOG_LIMITS.remaining).optional(),
  })
  .strict();
export type StartWork = z.infer<typeof StartWorkSchema>;

/** MCP: add a note, add or tick off what is left, pause or finish. */
export const UpdateWorkSchema = z
  .object({
    sessionId: IdSchema,
    note: z.string().trim().min(1).max(2000).optional(),
    addRemaining: z.array(ItemTextSchema).max(WORK_LOG_LIMITS.remaining).optional(),
    completed: z.array(z.string().max(10)).max(WORK_LOG_LIMITS.remaining).optional(),
    status: z.enum(['active', 'paused', 'done']).optional(),
    title: TitleSchema.optional(),
    targetUpdate: z.string().trim().min(1).max(100).optional(),
  })
  .strict();
export type UpdateWork = z.infer<typeof UpdateWorkSchema>;

/** MCP: find work to resume. Without a status, everything not archived. */
export const ListWorkSchema = z.object({ status: WorkSessionStatusSchema.optional() }).strict();
export type ListWork = z.infer<typeof ListWorkSchema>;

export const GetWorkSchema = z.object({ sessionId: IdSchema }).strict();

export const WorkSessionListQuerySchema = z
  .object({ status: WorkSessionStatusSchema.optional() })
  .strict();

export const WorkSessionParamsSchema = z.object({ orgId: IdSchema, sessionId: IdSchema }).strict();

/** Website: archive, resume or finish a session. */
export const UpdateWorkSessionRequestSchema = z
  .object({ status: WorkSessionStatusSchema })
  .strict();

/** Website: turn what is left into tasks. Without ids, every open item that has no task yet. */
export const MakeWorkTasksRequestSchema = z
  .object({ itemIds: z.array(z.string().max(10)).min(1).max(WORK_LOG_LIMITS.remaining).optional() })
  .strict();
export type MakeWorkTasksRequest = z.infer<typeof MakeWorkTasksRequestSchema>;

export const WorkLogSettingsSchema = z.object({ autoTasks: z.boolean() }).strict();
export type WorkLogSettingsDto = z.infer<typeof WorkLogSettingsSchema>;

// ───────────── Requests sent from the website ─────────────
//
// A person can hand a setup to their own AI tool (shipLua CLI, an MCP tool) from the dashboard:
// the request is a work session in their own log, with this source, that the tool finds with
// list_work and updates as it goes. The text is the person's words, kept as data.

/** The `source` of a work session a person sent from the website, until a tool picks it up. */
export const WEBSITE_REQUEST_SOURCE = 'shipLua website';

/** Website: ask the person's AI tool to set up a funnel in their game. */
export const FunnelSetupRequestSchema = z
  .object({
    projectId: IdSchema,
    description: z
      .string()
      .trim()
      .min(8, 'Describe the funnel in a sentence.')
      .max(1500)
      .regex(/^(?:[^\p{Cc}]|[\n\t])+$/u, 'Description contains invalid characters'),
  })
  .strict();
export type FunnelSetupRequest = z.infer<typeof FunnelSetupRequestSchema>;
