import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  OPEN_TASK_STATUSES,
  type ActivityItemDto,
  type CommandCenterDto,
  type TrendsDto,
  type CreateReleaseRequest,
  type AcceptTaskDraftRequest,
  type CreateTaskCommentRequest,
  type CreateTaskDraft,
  type CreateTaskRequest,
  type ReleaseDetailDto,
  type ReleaseDto,
  type TaskCommentDto,
  type TaskDetailDto,
  type TaskDraftDto,
  type TaskEventDto,
  type TaskEventKind,
  type TaskListQuery,
  type TaskPriorityDto,
  type TaskSummaryDto,
  type UpdateReleaseRequest,
  type UpdateTaskRequest,
} from '@luaflow/contracts';
import {
  Prisma,
  isUniqueViolation,
  withTenant,
  type DatabaseClient,
  type Release,
  type TaskDraft,
  type TransactionClient,
} from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import type { Action, AuthorizationRequest } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import { addDays, fromDateString, resolveToday, toDateString } from './dates.js';
import {
  buildAttention,
  computeReadiness,
  isOpen,
  type FindingFacts,
  type TaskFacts,
} from './insights.js';

/** Policy enforcement point (implemented by OrgsService). */
export interface Authorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

export interface WorkServiceOptions {
  clock?: () => Date;
  maxTasksPerOrg?: number;
}

const TASK_NOT_FOUND = 'Task not found.';
const RELEASE_NOT_FOUND = 'Release not found.';
const MAX_BLOCKERS = 50;
/** Pending drafts per studio; stops a runaway tool from flooding the review queue. */
const MAX_PENDING_DRAFTS = 100;
const DRAFT_NOT_FOUND = 'That draft was not found or was already handled.';
const RANK_STEP = 1024;

const PRIORITY_ORDER: Record<TaskPriorityDto, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
  NONE: 4,
};

const SEVERITY_PRIORITY: Record<string, TaskPriorityDto> = {
  CRITICAL: 'URGENT',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  INFO: 'LOW',
};

const taskInclude = {
  _count: { select: { comments: true } },
  blockedBy: { select: { blockedBy: { select: { status: true } } } },
} satisfies Prisma.TaskInclude;

type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

type Names = ReadonlyMap<string, string>;

const iso = (value: Date | null): string | null => (value ? value.toISOString() : null);

function openBlockers(task: TaskRow): number {
  return task.blockedBy.filter((dep) => isOpen(dep.blockedBy.status)).length;
}

function toSummary(task: TaskRow, names: Names): TaskSummaryDto {
  return {
    id: task.id,
    number: task.number,
    title: task.title,
    status: task.status,
    priority: task.priority,
    assignee: task.assigneeId
      ? { userId: task.assigneeId, displayName: names.get(task.assigneeId) ?? 'Former member' }
      : null,
    dueDate: task.dueDate ? toDateString(task.dueDate) : null,
    labels: task.labels,
    projectId: task.projectId,
    releaseId: task.releaseId,
    rank: task.rank,
    findingId: task.findingId,
    createdByType: task.createdByType,
    openBlockers: openBlockers(task),
    commentCount: task._count.comments,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    completedAt: iso(task.completedAt),
  };
}

function toFacts(task: TaskRow): TaskFacts {
  return {
    id: task.id,
    number: task.number,
    title: task.title,
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate ? toDateString(task.dueDate) : null,
    assigneeId: task.assigneeId,
    releaseId: task.releaseId,
    openBlockers: openBlockers(task),
  };
}

function sortForBoard(a: TaskSummaryDto, b: TaskSummaryDto): number {
  return a.rank - b.rank || a.number - b.number;
}

/** Days on the briefing sparklines, today included. */
const TREND_DAYS = 28;

function buildTrends(
  today: string,
  doneTasks: { completedAt: Date | null }[],
  criticalFindings: { firstSeenAt: Date; resolvedAt: Date | null; status: string }[],
): TrendsDto {
  const days = Array.from({ length: TREND_DAYS }, (_, i) => addDays(today, i + 1 - TREND_DAYS));
  const doneByDay = new Map<string, number>();
  for (const task of doneTasks) {
    if (!task.completedAt) continue;
    const day = toDateString(task.completedAt);
    doneByDay.set(day, (doneByDay.get(day) ?? 0) + 1);
  }
  const open = criticalFindings.filter(
    (f) => f.resolvedAt !== null || f.status === 'OPEN' || f.status === 'ACKNOWLEDGED',
  );
  return {
    days,
    done: days.map((day) => doneByDay.get(day) ?? 0),
    criticalOpen: days.map((day) => {
      const end = fromDateString(addDays(day, 1)).getTime();
      return open.filter(
        (f) =>
          f.firstSeenAt.getTime() < end && (f.resolvedAt === null || f.resolvedAt.getTime() >= end),
      ).length;
    }),
  };
}

export class WorkService {
  private readonly clock: () => Date;
  private readonly maxTasks: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: Authorizer,
    options: WorkServiceOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.maxTasks = options.maxTasksPerOrg ?? 10_000;
  }

  // ───────────── Tasks ─────────────

  async listTasks(ctx: MembershipContext, query: TaskListQuery): Promise<TaskSummaryDto[]> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    const orgId = ctx.org.id;
    const where: Prisma.TaskWhereInput = { orgId };
    if (query.status?.length) where.status = { in: query.status };
    if (query.assignee === 'me') where.assigneeId = ctx.membership.userId;
    else if (query.assignee === 'none') where.assigneeId = null;
    else if (query.assignee) where.assigneeId = query.assignee;
    if (query.releaseId === 'none') where.releaseId = null;
    else if (query.releaseId) where.releaseId = query.releaseId;
    if (query.projectId) where.projectId = query.projectId;
    if (query.q) {
      const number = /^(?:[a-z]{1,5}-)?#?(\d{1,9})$/i.exec(query.q)?.[1];
      where.OR = [
        { title: { contains: query.q, mode: 'insensitive' } },
        ...(number ? [{ number: Number(number) }] : []),
      ];
    }
    return withTenant(this.db, orgId, async (tx) => {
      const tasks = await tx.task.findMany({
        where,
        include: taskInclude,
        orderBy: [{ rank: 'asc' }, { number: 'asc' }],
        take: 1000,
      });
      const names = await this.names(
        tx,
        tasks.map((task) => task.assigneeId),
      );
      return tasks.map((task) => toSummary(task, names));
    });
  }

  async getTask(ctx: MembershipContext, taskId: string): Promise<TaskDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    return withTenant(this.db, ctx.org.id, (tx) => this.detail(tx, ctx.org.id, taskId));
  }

  /** Looks a task up by its studio number, for links like /tasks/42. */
  async getTaskByNumber(ctx: MembershipContext, number: number): Promise<TaskDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      const task = await tx.task.findFirst({
        where: { orgId: ctx.org.id, number },
        select: { id: true },
      });
      if (!task) throw new AppError('not_found', TASK_NOT_FOUND);
      return this.detail(tx, ctx.org.id, task.id);
    });
  }

  async createTask(
    ctx: MembershipContext,
    input: CreateTaskRequest,
    request: RequestMeta,
  ): Promise<TaskDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.validateLinks(tx, orgId, input);
      const id = await this.insertTask(tx, ctx, {
        title: input.title,
        description: input.description ?? null,
        status: input.status ?? 'TODO',
        priority: input.priority ?? 'NONE',
        assigneeId: input.assigneeId ?? null,
        dueDate: input.dueDate ?? null,
        labels: input.labels ?? [],
        projectId: input.projectId ?? null,
        releaseId: input.releaseId ?? null,
        findingId: null,
      });
      return this.detail(tx, orgId, id);
    });
  }

  async updateTask(
    ctx: MembershipContext,
    taskId: string,
    input: UpdateTaskRequest,
    request: RequestMeta,
  ): Promise<TaskDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const task = await tx.task.findFirst({ where: { id: taskId, orgId } });
      if (!task) throw new AppError('not_found', TASK_NOT_FOUND);
      await this.validateLinks(tx, orgId, input);

      const data: Prisma.TaskUncheckedUpdateInput = {};
      const events: { kind: TaskEventKind; data: Record<string, unknown> | null }[] = [];
      const change = (kind: TaskEventKind, from: unknown, to: unknown) =>
        events.push({ kind, data: { from, to } });

      if (input.title !== undefined && input.title !== task.title) {
        data.title = input.title;
        events.push({ kind: 'title', data: null });
      }
      if (input.description !== undefined && (input.description || null) !== task.description) {
        data.description = input.description || null;
        events.push({ kind: 'description', data: null });
      }
      if (input.status !== undefined && input.status !== task.status) {
        data.status = input.status;
        const finished = input.status === 'DONE' || input.status === 'CANCELED';
        data.completedAt = finished ? this.clock() : null;
        if (input.rank === undefined) {
          data.rank = (await this.endRank(tx, orgId, input.status)) ?? 0;
        }
        change('status', task.status, input.status);
      }
      if (input.priority !== undefined && input.priority !== task.priority) {
        data.priority = input.priority;
        change('priority', task.priority, input.priority);
      }
      if (input.assigneeId !== undefined && input.assigneeId !== task.assigneeId) {
        data.assigneeId = input.assigneeId;
        change('assignee', task.assigneeId, input.assigneeId);
      }
      const due = task.dueDate ? toDateString(task.dueDate) : null;
      if (input.dueDate !== undefined && input.dueDate !== due) {
        data.dueDate = input.dueDate ? fromDateString(input.dueDate) : null;
        change('due_date', due, input.dueDate);
      }
      if (input.labels !== undefined && input.labels.join(',') !== task.labels.join(',')) {
        data.labels = input.labels;
        change('labels', task.labels, input.labels);
      }
      if (input.projectId !== undefined && input.projectId !== task.projectId) {
        data.projectId = input.projectId;
        change('project', task.projectId, input.projectId);
      }
      if (input.releaseId !== undefined && input.releaseId !== task.releaseId) {
        data.releaseId = input.releaseId;
        change('release', task.releaseId, input.releaseId);
      }
      if (input.rank !== undefined) {
        data.rank = input.rank;
      }
      if (Object.keys(data).length > 0) {
        await tx.task.update({ where: { id: task.id }, data });
      }
      for (const event of events) {
        await this.recordEvent(tx, ctx, task.id, event.kind, event.data);
      }
      return this.detail(tx, orgId, task.id);
    });
  }

  async deleteTask(ctx: MembershipContext, taskId: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'task.delete', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const task = await tx.task.findFirst({ where: { id: taskId, orgId } });
      if (!task) throw new AppError('not_found', TASK_NOT_FOUND);
      await tx.task.delete({ where: { id: task.id } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'task.deleted',
          targetType: 'task',
          targetId: task.id,
          metadata: { number: task.number },
          request,
        },
        tx,
      );
    });
  }

  async addComment(
    ctx: MembershipContext,
    taskId: string,
    input: CreateTaskCommentRequest,
    request: RequestMeta,
  ): Promise<TaskCommentDto> {
    await this.authorizer.assertAllowed(ctx, 'task.comment', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const task = await tx.task.findFirst({ where: { id: taskId, orgId }, select: { id: true } });
      if (!task) throw new AppError('not_found', TASK_NOT_FOUND);
      const comment = await tx.taskComment.create({
        data: { id: uuidv7(), orgId, taskId, authorId: ctx.membership.userId, body: input.body },
      });
      await this.recordEvent(tx, ctx, taskId, 'commented', null);
      // Touch the task so lists sorted by activity see it.
      await tx.task.update({ where: { id: taskId }, data: { updatedAt: this.clock() } });
      const names = await this.names(tx, [comment.authorId]);
      return {
        id: comment.id,
        author: { userId: comment.authorId, displayName: names.get(comment.authorId) ?? '' },
        body: comment.body,
        createdAt: comment.createdAt.toISOString(),
        editedAt: null,
      };
    });
  }

  async addDependency(
    ctx: MembershipContext,
    taskId: string,
    blockedById: string,
    request: RequestMeta,
  ): Promise<TaskDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    if (taskId === blockedById) {
      throw new AppError('validation_failed', 'A task cannot wait on itself.');
    }
    return withTenant(this.db, orgId, async (tx) => {
      const tasks = await tx.task.findMany({
        where: { orgId, id: { in: [taskId, blockedById] } },
        select: { id: true, number: true },
      });
      if (tasks.length !== 2) throw new AppError('not_found', TASK_NOT_FOUND);
      // Serialize dependency edits so two requests cannot create a cycle together.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`deps:${orgId}`}, 0))`;
      const count = await tx.taskDependency.count({ where: { taskId } });
      if (count >= MAX_BLOCKERS) {
        throw new AppError('validation_failed', `A task can wait on up to ${MAX_BLOCKERS} tasks.`);
      }
      if (await this.reaches(tx, orgId, blockedById, taskId)) {
        throw new AppError(
          'conflict',
          'That would make the two tasks wait on each other. Remove the other link first.',
        );
      }
      try {
        await tx.taskDependency.create({ data: { orgId, taskId, blockedById } });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new AppError('conflict', 'This task already waits on that one.');
        }
        throw error;
      }
      const other = tasks.find((task) => task.id === blockedById);
      await this.recordEvent(tx, ctx, taskId, 'dependency_added', { number: other?.number });
      return this.detail(tx, orgId, taskId);
    });
  }

  async removeDependency(
    ctx: MembershipContext,
    taskId: string,
    blockedById: string,
    request: RequestMeta,
  ): Promise<TaskDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const removed = await tx.taskDependency.deleteMany({ where: { orgId, taskId, blockedById } });
      if (removed.count === 0) throw new AppError('not_found', 'That link does not exist.');
      const other = await tx.task.findFirst({
        where: { orgId, id: blockedById },
        select: { number: true },
      });
      await this.recordEvent(tx, ctx, taskId, 'dependency_removed', { number: other?.number });
      return this.detail(tx, orgId, taskId);
    });
  }

  /**
   * Creates a task from a Guardian finding, or returns the one already made from it, so two
   * clicks never make two tasks.
   */
  async createTaskFromFinding(
    ctx: MembershipContext,
    projectId: string,
    findingId: string,
    request: RequestMeta,
  ): Promise<{ task: TaskDetailDto; created: boolean }> {
    await this.authorizer.assertAllowed(ctx, 'finding.read');
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const finding = await tx.finding.findFirst({
        where: { id: findingId, orgId, projectId, project: { deletedAt: null } },
      });
      if (!finding) throw new AppError('not_found', 'Finding not found.');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`finding-task:${findingId}`}, 0))`;
      const existing = await tx.task.findFirst({
        where: { orgId, findingId },
        select: { id: true },
      });
      if (existing) {
        return { task: await this.detail(tx, orgId, existing.id), created: false };
      }
      const recommendation = finding.recommendation as { summary?: unknown } | null;
      const fix = typeof recommendation?.summary === 'string' ? recommendation.summary : null;
      const where = finding.scriptPath
        ? `${finding.scriptPath}${finding.line ? `:${finding.line}` : ''}`
        : null;
      const description = [
        finding.description,
        where ? `Where: ${where}` : null,
        fix ? `Suggested fix: ${fix}` : null,
      ]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 10_000);
      const id = await this.insertTask(tx, ctx, {
        title: finding.title.slice(0, 200),
        description,
        status: 'TODO',
        priority: SEVERITY_PRIORITY[finding.severity] ?? 'MEDIUM',
        assigneeId: null,
        dueDate: null,
        labels: ['guardian', finding.category.toLowerCase().slice(0, 32)],
        projectId,
        releaseId: null,
        findingId: finding.id,
      });
      return { task: await this.detail(tx, orgId, id), created: true };
    });
  }

  // ───────────── Drafts from AI tools ─────────────

  /**
   * Saves a task an AI tool proposed, through the MCP server or a ShipLua agent run. It stays off
   * the board until a person accepts it, and accepting runs as that person.
   */
  async createDraft(
    ctx: MembershipContext,
    input: CreateTaskDraft,
    origin: { source: string; tokenId?: string | null; agentRunId?: string | null },
  ): Promise<TaskDraftDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.validateLinks(tx, orgId, input);
      if (input.findingId) {
        const finding = await tx.finding.findFirst({
          where: {
            id: input.findingId,
            orgId,
            ...(input.projectId ? { projectId: input.projectId } : {}),
            project: { deletedAt: null },
          },
          select: { projectId: true },
        });
        if (!finding) {
          throw new AppError('validation_failed', 'That finding is not in this studio.', [
            { path: 'findingId', message: 'Unknown finding' },
          ]);
        }
        input = { ...input, projectId: finding.projectId };
      }
      const pending = await tx.taskDraft.count({ where: { orgId, status: 'PENDING' } });
      if (pending >= MAX_PENDING_DRAFTS) {
        throw new AppError(
          'plan_limit_reached',
          `There are already ${MAX_PENDING_DRAFTS} drafts waiting. Review them in ShipLua first.`,
        );
      }
      const id = uuidv7();
      await tx.taskDraft.create({
        data: {
          id,
          orgId,
          title: input.title,
          description: input.description || null,
          priority: input.priority ?? 'NONE',
          projectId: input.projectId ?? null,
          releaseId: input.releaseId ?? null,
          findingId: input.findingId ?? null,
          source: origin.source,
          proposedById: ctx.membership.userId,
          tokenId: origin.tokenId ?? null,
          agentRunId: origin.agentRunId ?? null,
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'task_draft.created',
          targetType: 'task_draft',
          targetId: id,
          metadata: origin.agentRunId
            ? { via: 'agent', agentRunId: origin.agentRunId }
            : { via: 'mcp', tokenId: origin.tokenId ?? null },
        },
        tx,
      );
      const [dto] = await this.draftDtos(tx, orgId, [
        await tx.taskDraft.findUniqueOrThrow({ where: { id } }),
      ]);
      return dto!;
    });
  }

  async listDrafts(ctx: MembershipContext): Promise<TaskDraftDto[]> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.taskDraft.findMany({
        where: { orgId, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
        take: MAX_PENDING_DRAFTS,
      });
      return this.draftDtos(tx, orgId, rows);
    });
  }

  /** Every proposal one agent run made, whatever happened to it since. */
  async listDraftsByRun(ctx: MembershipContext, agentRunId: string): Promise<TaskDraftDto[]> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.taskDraft.findMany({
        where: { orgId, agentRunId },
        orderBy: { createdAt: 'asc' },
        take: 50,
      });
      return this.draftDtos(tx, orgId, rows);
    });
  }

  /** A person turns a draft into a real task. The task is theirs, not the tool's. */
  async acceptDraft(
    ctx: MembershipContext,
    draftId: string,
    input: AcceptTaskDraftRequest,
    request: RequestMeta,
  ): Promise<TaskDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const draft = await this.lockPendingDraft(tx, orgId, draftId);
      // The experience or release may have gone since the draft was made.
      await this.validateLinks(tx, orgId, draft);
      let findingId = draft.findingId;
      if (findingId) {
        const taken = await tx.task.findFirst({
          where: { orgId, findingId },
          select: { id: true },
        });
        if (taken) findingId = null;
      }
      const taskId = await this.insertTask(tx, ctx, {
        title: input.title ?? draft.title,
        description: draft.description,
        status: 'TODO',
        priority: input.priority ?? draft.priority,
        assigneeId: null,
        dueDate: null,
        labels: ['ai-draft'],
        projectId: draft.projectId,
        releaseId: draft.releaseId,
        findingId,
      });
      const now = this.clock();
      await tx.taskDraft.update({
        where: { id: draft.id },
        data: { status: 'ACCEPTED', decidedById: ctx.membership.userId, decidedAt: now, taskId },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'task_draft.accepted',
          targetType: 'task_draft',
          targetId: draft.id,
          metadata: { taskId },
          request,
        },
        tx,
      );
      return this.detail(tx, orgId, taskId);
    });
  }

  async dismissDraft(ctx: MembershipContext, draftId: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const draft = await this.lockPendingDraft(tx, orgId, draftId);
      await tx.taskDraft.update({
        where: { id: draft.id },
        data: { status: 'DISMISSED', decidedById: ctx.membership.userId, decidedAt: this.clock() },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'task_draft.dismissed',
          targetType: 'task_draft',
          targetId: draft.id,
          request,
        },
        tx,
      );
    });
  }

  // ───────────── Releases ─────────────

  async listReleases(ctx: MembershipContext, todayInput?: string): Promise<ReleaseDto[]> {
    await this.authorizer.assertAllowed(ctx, 'release.read');
    const orgId = ctx.org.id;
    const today = resolveToday(todayInput, this.clock());
    return withTenant(this.db, orgId, async (tx) => {
      const releases = await tx.release.findMany({
        where: { orgId },
        orderBy: [{ targetDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
        take: 200,
      });
      const tasks = await tx.task.findMany({
        where: { orgId, releaseId: { in: releases.map((release) => release.id) } },
        include: taskInclude,
      });
      return releases.map((release) =>
        this.toRelease(
          release,
          tasks.filter((task) => task.releaseId === release.id).map(toFacts),
          today,
        ),
      );
    });
  }

  async getRelease(
    ctx: MembershipContext,
    releaseId: string,
    todayInput?: string,
  ): Promise<ReleaseDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'release.read');
    const orgId = ctx.org.id;
    const today = resolveToday(todayInput, this.clock());
    return withTenant(this.db, orgId, async (tx) => {
      const release = await tx.release.findFirst({ where: { id: releaseId, orgId } });
      if (!release) throw new AppError('not_found', RELEASE_NOT_FOUND);
      return this.releaseDetail(tx, release, today);
    });
  }

  async createRelease(
    ctx: MembershipContext,
    input: CreateReleaseRequest,
    request: RequestMeta,
  ): Promise<ReleaseDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'release.manage', {}, request);
    const orgId = ctx.org.id;
    const today = resolveToday(undefined, this.clock());
    return withTenant(this.db, orgId, async (tx) => {
      await this.validateLinks(tx, orgId, { projectId: input.projectId ?? null });
      const release = await tx.release.create({
        data: {
          id: uuidv7(),
          orgId,
          name: input.name,
          description: input.description || null,
          targetDate: input.targetDate ? fromDateString(input.targetDate) : null,
          projectId: input.projectId ?? null,
          createdById: ctx.membership.userId,
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'release.created',
          targetType: 'release',
          targetId: release.id,
          request,
        },
        tx,
      );
      return this.releaseDetail(tx, release, today);
    });
  }

  async updateRelease(
    ctx: MembershipContext,
    releaseId: string,
    input: UpdateReleaseRequest,
    request: RequestMeta,
  ): Promise<ReleaseDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'release.manage', {}, request);
    const orgId = ctx.org.id;
    const today = resolveToday(undefined, this.clock());
    return withTenant(this.db, orgId, async (tx) => {
      const release = await tx.release.findFirst({ where: { id: releaseId, orgId } });
      if (!release) throw new AppError('not_found', RELEASE_NOT_FOUND);
      if (input.projectId !== undefined) {
        await this.validateLinks(tx, orgId, { projectId: input.projectId });
      }
      const data: Prisma.ReleaseUncheckedUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.description !== undefined) data.description = input.description || null;
      if (input.projectId !== undefined) data.projectId = input.projectId;
      if (input.targetDate !== undefined) {
        data.targetDate = input.targetDate ? fromDateString(input.targetDate) : null;
      }
      if (input.status !== undefined && input.status !== release.status) {
        data.status = input.status;
        data.releasedAt = input.status === 'RELEASED' ? this.clock() : null;
      }
      const updated = await tx.release.update({ where: { id: release.id }, data });
      const oldDate = release.targetDate ? toDateString(release.targetDate) : null;
      const newDate = updated.targetDate ? toDateString(updated.targetDate) : null;
      if (release.status !== updated.status || oldDate !== newDate) {
        await this.audit.record(
          {
            orgId,
            actor: { type: 'USER', userId: ctx.membership.userId },
            action: 'release.updated',
            targetType: 'release',
            targetId: release.id,
            metadata: {
              fromStatus: release.status,
              toStatus: updated.status,
              fromDate: oldDate,
              toDate: newDate,
            },
            request,
          },
          tx,
        );
      }
      return this.releaseDetail(tx, updated, today);
    });
  }

  // ───────────── Command center ─────────────

  async commandCenter(ctx: MembershipContext, todayInput?: string): Promise<CommandCenterDto> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const today = resolveToday(todayInput, this.clock());
    const weekEnd = addDays(today, 7);
    const weekAgo = new Date(fromDateString(today).getTime() - 7 * 86_400_000);

    return withTenant(this.db, orgId, async (tx) => {
      const trendStart = fromDateString(addDays(today, 1 - TREND_DAYS));
      const [openTasks, doneLast7Days, releases, findings, events, doneTasks, criticalFindings] =
        await Promise.all([
          tx.task.findMany({
            where: { orgId, status: { in: [...OPEN_TASK_STATUSES] } },
            include: taskInclude,
            take: 5000,
          }),
          tx.task.count({ where: { orgId, status: 'DONE', completedAt: { gte: weekAgo } } }),
          tx.release.findMany({
            where: { orgId, status: { in: ['PLANNED', 'IN_PROGRESS'] } },
            orderBy: [{ targetDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
            take: 20,
          }),
          tx.finding.findMany({
            where: {
              orgId,
              severity: 'CRITICAL',
              status: { in: ['OPEN', 'ACKNOWLEDGED'] },
              project: { deletedAt: null, status: 'ACTIVE' },
            },
            include: { project: { select: { name: true } } },
            orderBy: { lastSeenAt: 'desc' },
            take: 20,
          }),
          tx.taskEvent.findMany({
            where: { orgId },
            orderBy: { createdAt: 'desc' },
            take: 15,
            include: { task: { select: { id: true, number: true, title: true } } },
          }),
          tx.task.findMany({
            where: { orgId, status: 'DONE', completedAt: { gte: trendStart } },
            select: { completedAt: true },
          }),
          // Findings closed before the window never show, so the last point equals today's count.
          tx.finding.findMany({
            where: {
              orgId,
              severity: 'CRITICAL',
              project: { deletedAt: null, status: 'ACTIVE' },
              OR: [
                { status: { in: ['OPEN', 'ACKNOWLEDGED'] } },
                { resolvedAt: { gte: trendStart } },
              ],
            },
            select: { firstSeenAt: true, resolvedAt: true, status: true },
          }),
        ]);

      const releaseTasks = await tx.task.findMany({
        where: { orgId, releaseId: { in: releases.map((release) => release.id) } },
        include: taskInclude,
      });
      const tracked = await tx.task.findMany({
        where: { orgId, findingId: { in: findings.map((finding) => finding.id) } },
        select: { findingId: true },
      });
      const trackedIds = new Set(tracked.map((task) => task.findingId));

      const members = await tx.membership.findMany({
        where: { orgId },
        include: { user: { select: { displayName: true } } },
      });
      const names: Names = new Map(members.map((m) => [m.userId, m.user.displayName]));
      const actorNames = await this.names(
        tx,
        events.map((event) => event.actorUserId),
        names,
      );

      const releaseDtos = releases.map((release) =>
        this.toRelease(
          release,
          releaseTasks.filter((task) => task.releaseId === release.id).map(toFacts),
          today,
        ),
      );
      const facts = openTasks.map(toFacts);
      const untracked: FindingFacts[] = findings
        .filter((finding) => !trackedIds.has(finding.id))
        .slice(0, 3)
        .map((finding) => ({
          id: finding.id,
          projectId: finding.projectId,
          projectName: finding.project.name,
          title: finding.title,
          severity: finding.severity,
        }));

      const myTasks = openTasks
        .filter((task) => task.assigneeId === userId)
        .map((task) => toSummary(task, names))
        .sort(
          (a, b) =>
            (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
            PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
            a.number - b.number,
        )
        .slice(0, 8);

      const workload = members
        .map((member) => {
          const mine = facts.filter((task) => task.assigneeId === member.userId);
          return {
            userId: member.userId,
            displayName: member.user.displayName,
            open: mine.length,
            inProgress: mine.filter((task) => task.status === 'IN_PROGRESS').length,
            overdue: mine.filter((task) => task.dueDate !== null && task.dueDate < today).length,
          };
        })
        .filter((row) => row.open > 0)
        .sort((a, b) => b.open - a.open)
        .slice(0, 8);

      const activity: ActivityItemDto[] = events.map((event) => ({
        ...this.toEvent(event, actorNames),
        task: event.task,
      }));

      return {
        today,
        counts: {
          open: facts.length,
          inProgress: facts.filter((task) => task.status === 'IN_PROGRESS').length,
          overdue: facts.filter((task) => task.dueDate !== null && task.dueDate < today).length,
          dueThisWeek: facts.filter(
            (task) => task.dueDate !== null && task.dueDate >= today && task.dueDate <= weekEnd,
          ).length,
          doneLast7Days,
        },
        trends: buildTrends(today, doneTasks, criticalFindings),
        attention: buildAttention({
          today,
          tasks: facts,
          releases: releaseDtos,
          untrackedCriticalFindings: untracked,
        }),
        myTasks,
        releases: releaseDtos.slice(0, 4),
        activity,
        workload,
      };
    });
  }

  // ───────────── Internals ─────────────

  private async insertTask(
    tx: TransactionClient,
    ctx: MembershipContext,
    input: {
      title: string;
      description: string | null;
      status: TaskSummaryDto['status'];
      priority: TaskPriorityDto;
      assigneeId: string | null;
      dueDate: string | null;
      labels: string[];
      projectId: string | null;
      releaseId: string | null;
      findingId: string | null;
    },
  ): Promise<string> {
    const orgId = ctx.org.id;
    // Numbers are per studio; serialize allocation so two creates never pick the same one.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`task-number:${orgId}`}, 0))`;
    const last = await tx.task.aggregate({
      where: { orgId },
      _max: { number: true },
      _count: true,
    });
    if (last._count >= this.maxTasks) {
      throw new AppError('plan_limit_reached', `Your plan allows up to ${this.maxTasks} tasks.`);
    }
    const id = uuidv7();
    const finished = input.status === 'DONE' || input.status === 'CANCELED';
    await tx.task.create({
      data: {
        id,
        orgId,
        number: (last._max.number ?? 0) + 1,
        title: input.title,
        description: input.description || null,
        status: input.status,
        priority: input.priority,
        assigneeId: input.assigneeId,
        dueDate: input.dueDate ? fromDateString(input.dueDate) : null,
        labels: input.labels,
        projectId: input.projectId,
        releaseId: input.releaseId,
        findingId: input.findingId,
        rank: (await this.endRank(tx, orgId, input.status)) ?? 0,
        createdById: ctx.membership.userId,
        createdByType: 'USER',
        completedAt: finished ? this.clock() : null,
      },
    });
    await this.recordEvent(tx, ctx, id, 'created', input.findingId ? { from: 'finding' } : null);
    return id;
  }

  private async endRank(
    tx: TransactionClient,
    orgId: string,
    status: TaskSummaryDto['status'],
  ): Promise<number> {
    const last = await tx.task.aggregate({ where: { orgId, status }, _max: { rank: true } });
    return (last._max.rank ?? 0) + RANK_STEP;
  }

  /** Checks that linked members, experiences and releases belong to this studio. */
  /** Row-locks a pending draft so two people deciding at once cannot both win. */
  private async lockPendingDraft(
    tx: TransactionClient,
    orgId: string,
    draftId: string,
  ): Promise<TaskDraft> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM task_drafts
      WHERE id = ${draftId}::uuid AND org_id = ${orgId}::uuid AND status = 'PENDING'
      FOR UPDATE`;
    if (locked.length !== 1) throw new AppError('not_found', DRAFT_NOT_FOUND);
    return tx.taskDraft.findUniqueOrThrow({ where: { id: draftId } });
  }

  private async draftDtos(
    tx: TransactionClient,
    orgId: string,
    rows: TaskDraft[],
  ): Promise<TaskDraftDto[]> {
    const ids = (pick: (r: TaskDraft) => string | null) => [
      ...new Set(rows.map(pick).filter((v): v is string => v !== null)),
    ];
    const [projects, releases, users, tasks] = await Promise.all([
      tx.project.findMany({
        where: { orgId, id: { in: ids((r) => r.projectId) } },
        select: { id: true, name: true },
      }),
      tx.release.findMany({
        where: { orgId, id: { in: ids((r) => r.releaseId) } },
        select: { id: true, name: true },
      }),
      tx.user.findMany({
        where: { id: { in: ids((r) => r.proposedById) } },
        select: { id: true, displayName: true },
      }),
      tx.task.findMany({
        where: { orgId, id: { in: ids((r) => r.taskId) } },
        select: { id: true, number: true },
      }),
    ]);
    const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
    const p = byId(projects);
    const rel = byId(releases);
    const u = byId(users);
    const t = byId(tasks);
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      priority: row.priority,
      project: row.projectId ? (p.get(row.projectId) ?? null) : null,
      release: row.releaseId ? (rel.get(row.releaseId) ?? null) : null,
      findingId: row.findingId,
      source: row.source,
      agentRunId: row.agentRunId,
      status: row.status,
      proposedBy: u.get(row.proposedById) ?? { id: row.proposedById, displayName: 'Former member' },
      taskNumber: row.taskId ? (t.get(row.taskId)?.number ?? null) : null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  private async validateLinks(
    tx: TransactionClient,
    orgId: string,
    input: { assigneeId?: string | null; projectId?: string | null; releaseId?: string | null },
  ): Promise<void> {
    if (input.assigneeId) {
      const member = await tx.membership.findFirst({
        where: { orgId, userId: input.assigneeId },
        select: { id: true },
      });
      if (!member) {
        throw new AppError('validation_failed', 'Assign the task to someone in this studio.', [
          { path: 'assigneeId', message: 'Not a member' },
        ]);
      }
    }
    if (input.projectId) {
      const project = await tx.project.findFirst({
        where: { orgId, id: input.projectId, deletedAt: null },
        select: { id: true },
      });
      if (!project) {
        throw new AppError('validation_failed', 'That experience is not in this studio.', [
          { path: 'projectId', message: 'Unknown experience' },
        ]);
      }
    }
    if (input.releaseId) {
      const release = await tx.release.findFirst({
        where: { orgId, id: input.releaseId },
        select: { id: true },
      });
      if (!release) {
        throw new AppError('validation_failed', 'That release is not in this studio.', [
          { path: 'releaseId', message: 'Unknown release' },
        ]);
      }
    }
  }

  /** Whether `from` already waits, directly or not, on `to`. */
  private async reaches(
    tx: TransactionClient,
    orgId: string,
    from: string,
    to: string,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ found: boolean }[]>`
      WITH RECURSIVE chain(id) AS (
        SELECT ${from}::uuid
        UNION
        SELECT d.blocked_by_id FROM task_dependencies d JOIN chain c ON d.task_id = c.id
        WHERE d.org_id = ${orgId}::uuid
      )
      SELECT EXISTS (SELECT 1 FROM chain WHERE id = ${to}::uuid) AS found`;
    return rows[0]?.found === true;
  }

  private async recordEvent(
    tx: TransactionClient,
    ctx: MembershipContext,
    taskId: string,
    kind: TaskEventKind,
    data: Record<string, unknown> | null,
  ): Promise<void> {
    await tx.taskEvent.create({
      data: {
        id: uuidv7(),
        orgId: ctx.org.id,
        taskId,
        actorType: 'USER',
        actorUserId: ctx.membership.userId,
        kind,
        data: data === null ? Prisma.DbNull : (data as Prisma.InputJsonObject),
      },
    });
  }

  private async names(
    tx: TransactionClient,
    ids: readonly (string | null)[],
    known: Names = new Map(),
  ): Promise<Names> {
    const missing = [...new Set(ids.filter((id): id is string => !!id && !known.has(id)))];
    if (missing.length === 0) return known;
    const users = await tx.user.findMany({
      where: { id: { in: missing } },
      select: { id: true, displayName: true },
    });
    return new Map([...known, ...users.map((user) => [user.id, user.displayName] as const)]);
  }

  private toEvent(
    event: {
      id: string;
      kind: string;
      actorType: 'USER' | 'SYSTEM' | 'AGENT';
      actorUserId: string | null;
      data: Prisma.JsonValue;
      createdAt: Date;
    },
    names: Names,
  ): TaskEventDto {
    const data =
      event.data && typeof event.data === 'object' && !Array.isArray(event.data)
        ? (event.data as Record<string, unknown>)
        : null;
    return {
      id: event.id,
      kind: event.kind as TaskEventKind,
      actor: {
        type: event.actorType,
        userId: event.actorUserId,
        displayName: event.actorUserId ? (names.get(event.actorUserId) ?? null) : null,
      },
      data,
      createdAt: event.createdAt.toISOString(),
    };
  }

  private toRelease(release: Release, tasks: TaskFacts[], today: string): ReleaseDto {
    return {
      id: release.id,
      name: release.name,
      description: release.description,
      status: release.status,
      targetDate: release.targetDate ? toDateString(release.targetDate) : null,
      projectId: release.projectId,
      releasedAt: iso(release.releasedAt),
      createdAt: release.createdAt.toISOString(),
      readiness: computeReadiness(tasks, today),
    };
  }

  private async releaseDetail(
    tx: TransactionClient,
    release: Release,
    today: string,
  ): Promise<ReleaseDetailDto> {
    const tasks = await tx.task.findMany({
      where: { orgId: release.orgId, releaseId: release.id },
      include: taskInclude,
      take: 1000,
    });
    const names = await this.names(
      tx,
      tasks.map((task) => task.assigneeId),
    );
    return {
      ...this.toRelease(release, tasks.map(toFacts), today),
      tasks: tasks.map((task) => toSummary(task, names)).sort(sortForBoard),
    };
  }

  private async detail(
    tx: TransactionClient,
    orgId: string,
    taskId: string,
  ): Promise<TaskDetailDto> {
    const task = await tx.task.findFirst({ where: { id: taskId, orgId }, include: taskInclude });
    if (!task) throw new AppError('not_found', TASK_NOT_FOUND);
    const [blockedBy, blocking, comments, events, finding] = await Promise.all([
      tx.taskDependency.findMany({
        where: { orgId, taskId },
        include: { blockedBy: { select: { id: true, number: true, title: true, status: true } } },
      }),
      tx.taskDependency.findMany({
        where: { orgId, blockedById: taskId },
        include: { task: { select: { id: true, number: true, title: true, status: true } } },
      }),
      tx.taskComment.findMany({
        where: { orgId, taskId },
        orderBy: { createdAt: 'asc' },
        take: 500,
      }),
      tx.taskEvent.findMany({ where: { orgId, taskId }, orderBy: { createdAt: 'asc' }, take: 500 }),
      task.findingId
        ? tx.finding.findFirst({ where: { orgId, id: task.findingId } })
        : Promise.resolve(null),
    ]);
    const names = await this.names(tx, [
      task.assigneeId,
      task.createdById,
      ...comments.map((comment) => comment.authorId),
      ...events.map((event) => event.actorUserId),
    ]);
    return {
      ...toSummary(task, names),
      description: task.description,
      createdBy: task.createdById
        ? { userId: task.createdById, displayName: names.get(task.createdById) ?? 'Former member' }
        : null,
      blockedBy: blockedBy.map((dep) => dep.blockedBy).sort((a, b) => a.number - b.number),
      blocking: blocking.map((dep) => dep.task).sort((a, b) => a.number - b.number),
      comments: comments.map((comment) => ({
        id: comment.id,
        author: {
          userId: comment.authorId,
          displayName: names.get(comment.authorId) ?? 'Former member',
        },
        body: comment.body,
        createdAt: comment.createdAt.toISOString(),
        editedAt: iso(comment.editedAt),
      })),
      events: events.map((event) => this.toEvent(event, names)),
      finding: finding
        ? {
            id: finding.id,
            projectId: finding.projectId,
            title: finding.title,
            severity: finding.severity,
            scriptPath: finding.scriptPath,
            line: finding.line,
          }
        : null,
    };
  }
}
