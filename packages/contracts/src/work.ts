import { z } from 'zod';
import { IdSchema } from './common.js';
import { SeveritySchema } from './projects.js';

// ───────────── Shared pieces ─────────────

/** A calendar date with no time of day, e.g. a due date or a release target. */
export const CalendarDateSchema = z.iso.date();

export const TaskStatusSchema = z.enum([
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'DONE',
  'CANCELED',
]);
export type TaskStatusDto = z.infer<typeof TaskStatusSchema>;

/** Statuses that still need work. */
export const OPEN_TASK_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW'] as const;

export const TaskPrioritySchema = z.enum(['NONE', 'LOW', 'MEDIUM', 'HIGH', 'URGENT']);
export type TaskPriorityDto = z.infer<typeof TaskPrioritySchema>;

export const ReleaseStatusSchema = z.enum(['PLANNED', 'IN_PROGRESS', 'RELEASED', 'CANCELED']);
export type ReleaseStatusDto = z.infer<typeof ReleaseStatusSchema>;

export const TaskTitleSchema = z
  .string()
  .trim()
  .min(1, 'Give the task a title')
  .max(200)
  .regex(/^[^\p{Cc}]+$/u, 'Title contains invalid characters');

const LabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[\p{L}\p{N} _.-]+$/u, 'Labels use letters, numbers, spaces, dots and dashes');

const LabelsSchema = z
  .array(LabelSchema)
  .max(8, 'Up to 8 labels')
  .transform((labels) => [...new Set(labels.map((label) => label.toLowerCase()))]);

const PersonSchema = z.object({ userId: IdSchema, displayName: z.string() });
export type PersonDto = z.infer<typeof PersonSchema>;

// ───────────── Tasks ─────────────

export const TaskRefSchema = z.object({
  id: IdSchema,
  number: z.number().int(),
  title: z.string(),
  status: TaskStatusSchema,
});
export type TaskRefDto = z.infer<typeof TaskRefSchema>;

export const TaskSummarySchema = z.object({
  id: IdSchema,
  number: z.number().int(),
  title: z.string(),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  assignee: PersonSchema.nullable(),
  dueDate: CalendarDateSchema.nullable(),
  labels: z.array(z.string()),
  projectId: IdSchema.nullable(),
  releaseId: IdSchema.nullable(),
  rank: z.number(),
  findingId: IdSchema.nullable(),
  createdByType: z.enum(['USER', 'SYSTEM', 'AGENT']),
  /** Tasks this one waits on that are not done or canceled. */
  openBlockers: z.number().int(),
  commentCount: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});
export type TaskSummaryDto = z.infer<typeof TaskSummarySchema>;

export const TaskCommentSchema = z.object({
  id: IdSchema,
  author: PersonSchema.nullable(),
  body: z.string(),
  createdAt: z.iso.datetime(),
  editedAt: z.iso.datetime().nullable(),
});
export type TaskCommentDto = z.infer<typeof TaskCommentSchema>;

export const TaskEventKindSchema = z.enum([
  'created',
  'status',
  'priority',
  'assignee',
  'due_date',
  'release',
  'project',
  'title',
  'description',
  'labels',
  'dependency_added',
  'dependency_removed',
  'commented',
]);
export type TaskEventKind = z.infer<typeof TaskEventKindSchema>;

export const TaskEventSchema = z.object({
  id: IdSchema,
  kind: TaskEventKindSchema,
  actor: z.object({
    type: z.enum(['USER', 'SYSTEM', 'AGENT']),
    userId: IdSchema.nullable(),
    displayName: z.string().nullable(),
  }),
  /** Small structured change, e.g. { from: 'TODO', to: 'DONE' }. */
  data: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.iso.datetime(),
});
export type TaskEventDto = z.infer<typeof TaskEventSchema>;

export const TaskDetailSchema = TaskSummarySchema.extend({
  description: z.string().nullable(),
  createdBy: PersonSchema.nullable(),
  blockedBy: z.array(TaskRefSchema),
  blocking: z.array(TaskRefSchema),
  comments: z.array(TaskCommentSchema),
  events: z.array(TaskEventSchema),
  finding: z
    .object({
      id: IdSchema,
      projectId: IdSchema,
      title: z.string(),
      severity: SeveritySchema,
      scriptPath: z.string().nullable(),
      line: z.number().int().nullable(),
    })
    .nullable(),
});
export type TaskDetailDto = z.infer<typeof TaskDetailSchema>;

export const CreateTaskRequestSchema = z
  .object({
    title: TaskTitleSchema,
    description: z.string().trim().max(10_000).optional(),
    status: TaskStatusSchema.optional(),
    priority: TaskPrioritySchema.optional(),
    assigneeId: IdSchema.nullable().optional(),
    dueDate: CalendarDateSchema.nullable().optional(),
    labels: LabelsSchema.optional(),
    projectId: IdSchema.nullable().optional(),
    releaseId: IdSchema.nullable().optional(),
  })
  .strict();
export type CreateTaskRequest = z.infer<typeof CreateTaskRequestSchema>;

export const UpdateTaskRequestSchema = z
  .object({
    title: TaskTitleSchema.optional(),
    description: z.string().trim().max(10_000).nullable().optional(),
    status: TaskStatusSchema.optional(),
    priority: TaskPrioritySchema.optional(),
    assigneeId: IdSchema.nullable().optional(),
    dueDate: CalendarDateSchema.nullable().optional(),
    labels: LabelsSchema.optional(),
    projectId: IdSchema.nullable().optional(),
    releaseId: IdSchema.nullable().optional(),
    /** Position inside its status column; lower comes first. */
    rank: z.number().finite().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateTaskRequest = z.infer<typeof UpdateTaskRequestSchema>;

export const TaskListQuerySchema = z
  .object({
    /** Comma-separated statuses. */
    status: z
      .string()
      .max(200)
      .transform((value) => value.split(',').filter(Boolean))
      .pipe(z.array(TaskStatusSchema).max(6))
      .optional(),
    /** A member id, `me`, or `none` for unassigned. */
    assignee: z.union([IdSchema, z.enum(['me', 'none'])]).optional(),
    releaseId: z.union([IdSchema, z.literal('none')]).optional(),
    projectId: IdSchema.optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();
export type TaskListQuery = z.infer<typeof TaskListQuerySchema>;

export const TaskParamsSchema = z.object({ orgId: IdSchema, taskId: IdSchema }).strict();
export const TaskDependencyParamsSchema = z
  .object({ orgId: IdSchema, taskId: IdSchema, blockedById: IdSchema })
  .strict();

export const CreateTaskCommentRequestSchema = z
  .object({ body: z.string().trim().min(1, 'Write a comment').max(5000) })
  .strict();
export type CreateTaskCommentRequest = z.infer<typeof CreateTaskCommentRequestSchema>;

export const AddTaskDependencyRequestSchema = z.object({ blockedById: IdSchema }).strict();
export type AddTaskDependencyRequest = z.infer<typeof AddTaskDependencyRequestSchema>;

export const FindingTaskParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, findingId: IdSchema })
  .strict();

// ───────────── Releases ─────────────

export const ReleaseReadinessSchema = z.object({
  total: z.number().int(),
  done: z.number().int(),
  open: z.number().int(),
  /** Open tasks waiting on another open task. */
  blocked: z.number().int(),
  /** Open tasks marked urgent or high. */
  highPriorityOpen: z.number().int(),
  /** Open tasks with a due date before today. */
  overdue: z.number().int(),
  unassigned: z.number().int(),
  /** Done share of tasks that were not canceled, 0 to 100. */
  percent: z.number().int(),
});
export type ReleaseReadinessDto = z.infer<typeof ReleaseReadinessSchema>;

export const ReleaseSchema = z.object({
  id: IdSchema,
  name: z.string(),
  description: z.string().nullable(),
  status: ReleaseStatusSchema,
  targetDate: CalendarDateSchema.nullable(),
  projectId: IdSchema.nullable(),
  releasedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  readiness: ReleaseReadinessSchema,
});
export type ReleaseDto = z.infer<typeof ReleaseSchema>;

export const ReleaseDetailSchema = ReleaseSchema.extend({ tasks: z.array(TaskSummarySchema) });
export type ReleaseDetailDto = z.infer<typeof ReleaseDetailSchema>;

const ReleaseNameSchema = z
  .string()
  .trim()
  .min(1, 'Name the release')
  .max(100)
  .regex(/^[^\p{Cc}]+$/u, 'Name contains invalid characters');

export const CreateReleaseRequestSchema = z
  .object({
    name: ReleaseNameSchema,
    description: z.string().trim().max(5000).optional(),
    targetDate: CalendarDateSchema.nullable().optional(),
    projectId: IdSchema.nullable().optional(),
  })
  .strict();
export type CreateReleaseRequest = z.infer<typeof CreateReleaseRequestSchema>;

export const UpdateReleaseRequestSchema = z
  .object({
    name: ReleaseNameSchema.optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    targetDate: CalendarDateSchema.nullable().optional(),
    projectId: IdSchema.nullable().optional(),
    status: ReleaseStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateReleaseRequest = z.infer<typeof UpdateReleaseRequestSchema>;

export const ReleaseParamsSchema = z.object({ orgId: IdSchema, releaseId: IdSchema }).strict();

/** The caller's local date, so "overdue" and "this week" follow the studio member's calendar. */
export const TodayQuerySchema = z.object({ today: CalendarDateSchema.optional() }).strict();
export type TodayQuery = z.infer<typeof TodayQuerySchema>;

// ───────────── Command center ─────────────

export const AttentionItemSchema = z.object({
  kind: z.enum([
    'overdue_task',
    'blocked_task',
    'release_at_risk',
    'critical_finding',
    'unassigned_urgent',
  ]),
  level: z.enum(['critical', 'warning']),
  title: z.string(),
  detail: z.string(),
  target: z.discriminatedUnion('type', [
    z.object({ type: z.literal('task'), taskId: IdSchema, number: z.number().int() }),
    z.object({ type: z.literal('release'), releaseId: IdSchema }),
    z.object({ type: z.literal('finding'), projectId: IdSchema, findingId: IdSchema }),
  ]),
});
export type AttentionItemDto = z.infer<typeof AttentionItemSchema>;

export const ActivityItemSchema = TaskEventSchema.extend({
  task: z.object({ id: IdSchema, number: z.number().int(), title: z.string() }),
});
export type ActivityItemDto = z.infer<typeof ActivityItemSchema>;

/** Daily series for the briefing tiles, oldest day first. Counted, never estimated. */
export const TrendsSchema = z.object({
  days: z.array(CalendarDateSchema),
  /** Tasks marked done on each day. */
  done: z.array(z.number().int()),
  /** Critical Guardian findings still open at the end of each day. */
  criticalOpen: z.array(z.number().int()),
});
export type TrendsDto = z.infer<typeof TrendsSchema>;

export const CommandCenterSchema = z.object({
  today: CalendarDateSchema,
  counts: z.object({
    open: z.number().int(),
    inProgress: z.number().int(),
    overdue: z.number().int(),
    dueThisWeek: z.number().int(),
    doneLast7Days: z.number().int(),
  }),
  trends: TrendsSchema,
  attention: z.array(AttentionItemSchema),
  myTasks: z.array(TaskSummarySchema),
  releases: z.array(ReleaseSchema),
  activity: z.array(ActivityItemSchema),
  workload: z.array(
    PersonSchema.extend({
      open: z.number().int(),
      inProgress: z.number().int(),
      overdue: z.number().int(),
    }),
  ),
});
export type CommandCenterDto = z.infer<typeof CommandCenterSchema>;
