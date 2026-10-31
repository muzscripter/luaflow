import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  OPEN_TASK_STATUSES,
  type ActivityItemDto,
  type CommandCenterDto,
  type TrendsDto,
  type CreateReleaseRequest,
  type AcceptTaskDraftRequest,
  type ApprovalTrailDto,
  type ApprovalsDto,
  type CreateTaskCommentRequest,
  type CreateTaskDraft,
  type CreateTaskRequest,
  type CreateLiveOpsEventRequest,
  type EventPlan,
  type WorkPlan,
  type LiveOpsEventDetailDto,
  type LiveOpsEventDto,
  type LiveOpsEventListQuery,
  type LiveOpsPhaseDto,
  type ProposeTaskUpdate,
  type PlanTask,
  type PlanDoc,
  type PlanSettingsDto,
  type ReleasePlan,
  type UpdateDetails,
  type ShiftEventTasksRequest,
  TaskDraftPayloadSchema,
  type TaskDraftPayload,
  type UpdateLiveOpsEventRequest,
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
  type LiveOpsEvent,
  type Release,
  type Task,
  type TaskDraft,
  type TransactionClient,
} from '@luaflow/db';
import {
  canSeeOptionalGame,
  gameWhere,
  optionalGameWhere,
  projectWhere,
  type GameScope,
  type MembershipContext,
} from '@luaflow/orgs';
import { roleCan, type Action, type AuthorizationRequest } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import { DECIDE_ACTION, draftActions, draftRisk, mayAutoAccept } from './approvals.js';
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
const RELEASE_NOT_FOUND = 'Update not found.';
const EVENT_NOT_FOUND = 'Event not found.';
/** Events per studio, past ones included. */
const MAX_EVENTS = 2000;
const MAX_BLOCKERS = 50;
/** Pending drafts per studio; stops a runaway tool from flooding the review queue. */
const MAX_PENDING_DRAFTS = 100;
const DRAFT_NOT_FOUND = 'That draft was not found or was already handled.';
/** Audit actions shown in a proposal's trail. */
const TRAIL_EVENT: Record<string, 'proposed' | 'approved' | 'rejected'> = {
  'task_draft.created': 'proposed',
  'task_draft.accepted': 'approved',
  'task_draft.dismissed': 'rejected',
};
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

/** Who proposed a draft: an MCP token or a shipLua agent run, acting for a member. */
export interface DraftOrigin {
  source: string;
  tokenId?: string | null;
  agentRunId?: string | null;
}

/** Where an event is in time. Completed and canceled events keep that label whatever the date. */
export function eventPhase(
  event: { status: string; startsAt: Date; endsAt: Date },
  now: Date,
): LiveOpsPhaseDto {
  if (event.status === 'COMPLETED') return 'completed';
  if (event.status === 'CANCELED') return 'canceled';
  if (now < event.startsAt) return 'upcoming';
  if (now < event.endsAt) return 'live';
  return 'ended';
}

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
    eventId: task.eventId,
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
    const where: Prisma.TaskWhereInput = { orgId, ...optionalGameWhere(ctx) };
    if (query.status?.length) where.status = { in: query.status };
    if (query.assignee === 'me') where.assigneeId = ctx.membership.userId;
    else if (query.assignee === 'none') where.assigneeId = null;
    else if (query.assignee) where.assigneeId = query.assignee;
    if (query.releaseId === 'none') where.releaseId = null;
    else if (query.releaseId) where.releaseId = query.releaseId;
    if (query.projectId) where.projectId = query.projectId;
    if (query.eventId) where.eventId = query.eventId;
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
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.assertTaskVisible(tx, ctx, taskId);
      return this.detail(tx, ctx.org.id, taskId, ctx.membership.userId);
    });
  }

  /** Looks a task up by its studio number, for links like /tasks/42. */
  async getTaskByNumber(ctx: MembershipContext, number: number): Promise<TaskDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      const task = await tx.task.findFirst({
        where: { orgId: ctx.org.id, number, ...optionalGameWhere(ctx) },
        select: { id: true },
      });
      if (!task) throw new AppError('not_found', TASK_NOT_FOUND);
      return this.detail(tx, ctx.org.id, task.id, ctx.membership.userId);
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
      await this.validateLinks(tx, ctx, orgId, input);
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
        eventId: input.eventId ?? null,
        docId: input.docId ?? null,
        findingId: null,
      });
      return this.detail(tx, orgId, id, ctx.membership.userId);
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
      const task = await tx.task.findFirst({
        where: { id: taskId, orgId, ...optionalGameWhere(ctx) },
      });
      if (!task) throw new AppError('not_found', TASK_NOT_FOUND);
      await this.validateLinks(tx, ctx, orgId, input);

      await this.applyTaskUpdate(tx, ctx, task, input);
      return this.detail(tx, orgId, task.id, ctx.membership.userId);
    });
  }

  async deleteTask(ctx: MembershipContext, taskId: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'task.delete', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, orgId, ...optionalGameWhere(ctx) },
      });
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
      const task = await tx.task.findFirst({
        where: { id: taskId, orgId, ...optionalGameWhere(ctx) },
        select: { id: true },
      });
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
        where: { orgId, id: { in: [taskId, blockedById] }, ...optionalGameWhere(ctx) },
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
      return this.detail(tx, orgId, taskId, ctx.membership.userId);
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
      await this.assertTaskVisible(tx, ctx, taskId);
      const removed = await tx.taskDependency.deleteMany({ where: { orgId, taskId, blockedById } });
      if (removed.count === 0) throw new AppError('not_found', 'That link does not exist.');
      const other = await tx.task.findFirst({
        where: { orgId, id: blockedById },
        select: { number: true },
      });
      await this.recordEvent(tx, ctx, taskId, 'dependency_removed', { number: other?.number });
      return this.detail(tx, orgId, taskId, ctx.membership.userId);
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
        return {
          task: await this.detail(tx, orgId, existing.id, ctx.membership.userId),
          created: false,
        };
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
      return { task: await this.detail(tx, orgId, id, ctx.membership.userId), created: true };
    });
  }

  // ───────────── Drafts from AI tools ─────────────

  /**
   * Saves a task an AI tool proposed, through the MCP server or a shipLua agent run. It stays off
   * the board until a person accepts it, and accepting runs as that person.
   */
  async createDraft(
    ctx: MembershipContext,
    input: CreateTaskDraft,
    origin: DraftOrigin,
  ): Promise<TaskDraftDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.validateLinks(tx, ctx, orgId, input);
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
      await this.assertDraftRoom(tx, orgId);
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
          eventId: input.eventId ?? null,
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
        where: { orgId, status: 'PENDING', ...optionalGameWhere(ctx) },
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
        where: { orgId, agentRunId, ...optionalGameWhere(ctx) },
        orderBy: { createdAt: 'asc' },
        take: 50,
      });
      return this.draftDtos(tx, orgId, rows);
    });
  }

  /** Every proposal from a set of runs, for a conversation's answers. */
  async listDraftsByRuns(ctx: MembershipContext, agentRunIds: string[]): Promise<TaskDraftDto[]> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    if (agentRunIds.length === 0) return [];
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.taskDraft.findMany({
        where: { orgId, agentRunId: { in: agentRunIds }, ...optionalGameWhere(ctx) },
        orderBy: { createdAt: 'asc' },
        take: 500,
      });
      return this.draftDtos(tx, orgId, rows);
    });
  }

  /**
   * The Approvals inbox: proposals waiting for a person, and those decided in the last 30 days,
   * each with the policy actions approving it needs.
   */
  async listApprovals(ctx: MembershipContext): Promise<ApprovalsDto> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    const orgId = ctx.org.id;
    const since = new Date(this.clock().getTime() - 30 * 86_400_000);
    return withTenant(this.db, orgId, async (tx) => {
      const [pending, decided] = await Promise.all([
        tx.taskDraft.findMany({
          where: { orgId, status: 'PENDING', ...optionalGameWhere(ctx) },
          orderBy: { createdAt: 'desc' },
          take: MAX_PENDING_DRAFTS,
        }),
        tx.taskDraft.findMany({
          where: {
            orgId,
            status: { in: ['ACCEPTED', 'DISMISSED'] },
            decidedAt: { gte: since },
            ...optionalGameWhere(ctx),
          },
          orderBy: { decidedAt: 'desc' },
          take: 50,
        }),
      ]);
      const item = (draft: TaskDraftDto) => ({
        draft,
        requires: draftActions(draft.kind, draft.payload),
        risk: draftRisk(draft.kind, draft.payload),
      });
      return {
        awaiting: (await this.draftDtos(tx, orgId, pending)).map(item),
        done: (await this.draftDtos(tx, orgId, decided)).map(item),
      };
    });
  }

  /**
   * The audit log rows about one proposal: who proposed it through which tool, and who decided.
   * Only the event, the member's name and the time; never IPs, request ids or raw metadata.
   */
  async draftTrail(ctx: MembershipContext, draftId: string): Promise<ApprovalTrailDto> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const draft = await tx.taskDraft.findFirst({
        where: { id: draftId, orgId, ...optionalGameWhere(ctx) },
        select: { id: true },
      });
      if (!draft) throw new AppError('not_found', 'That proposal was not found.');
      const rows = await tx.auditLog.findMany({
        where: {
          orgId,
          targetType: 'task_draft',
          targetId: draft.id,
          action: { in: Object.keys(TRAIL_EVENT) },
        },
        orderBy: { createdAt: 'asc' },
        take: 20,
        select: { id: true, action: true, actorUserId: true, metadata: true, createdAt: true },
      });
      const userIds = [...new Set(rows.map((r) => r.actorUserId).filter((v) => v !== null))];
      const users = await tx.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, displayName: true },
      });
      const names = new Map(users.map((u) => [u.id, u.displayName]));
      return {
        items: rows.map((row) => {
          const via =
            row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
              ? (row.metadata as Record<string, unknown>).via
              : undefined;
          return {
            id: row.id,
            event: TRAIL_EVENT[row.action]!,
            actor: (row.actorUserId && names.get(row.actorUserId)) || 'A former member',
            via: via === 'agent' || via === 'mcp' || via === 'always_allow' ? via : null,
            at: row.createdAt.toISOString(),
          };
        }),
      };
    });
  }

  /** An AI tool proposes changes to one task. Nothing changes until a person accepts. */
  async proposeTaskUpdate(
    ctx: MembershipContext,
    input: ProposeTaskUpdate,
    origin: DraftOrigin,
  ): Promise<TaskDraftDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: input.taskId, orgId, ...optionalGameWhere(ctx) },
        select: { id: true, number: true, title: true, projectId: true },
      });
      if (!task) {
        throw new AppError('validation_failed', 'That task is not in this studio.', [
          { path: 'taskId', message: 'Unknown task' },
        ]);
      }
      await this.validateLinks(tx, ctx, orgId, input.changes);
      await this.assertDraftRoom(tx, orgId);
      return this.saveDraft(tx, ctx, origin, {
        kind: 'TASK_UPDATE',
        title: `Change #${task.number}: ${task.title}`.slice(0, 200),
        description: input.reason,
        targetTaskId: task.id,
        projectId: task.projectId,
        payload: { kind: 'TASK_UPDATE', changes: input.changes, reason: input.reason },
      });
    });
  }

  /** An AI tool proposes a release with its tasks. Accepting needs release.manage. */
  async draftReleasePlan(
    ctx: MembershipContext,
    proposed: ReleasePlan,
    origin: DraftOrigin,
  ): Promise<TaskDraftDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write');
    const orgId = ctx.org.id;
    const settings = await this.planSettings(ctx);
    const plan = shapePlan(proposed, settings);
    assertPlanDependencies(plan.tasks);
    if (plan.update) assertUpdateDetails(plan.update, this.clock());
    const draft = await withTenant(this.db, orgId, async (tx) => {
      await this.validateLinks(tx, ctx, orgId, { projectId: plan.projectId ?? null });
      await this.validatePlanTasks(tx, orgId, plan.tasks);
      await this.assertDraftRoom(tx, orgId);
      return this.saveDraft(tx, ctx, origin, {
        kind: 'RELEASE_PLAN',
        title: plan.name,
        description: plan.description ?? null,
        projectId: plan.projectId ?? null,
        payload: { kind: 'RELEASE_PLAN', plan },
      });
    });
    return this.autoAccept(ctx, draft, origin, settings);
  }

  /** An AI tool proposes a LiveOps event with its prep tasks. Accepting needs liveops.manage. */
  async draftEventPlan(
    ctx: MembershipContext,
    proposed: EventPlan,
    origin: DraftOrigin,
  ): Promise<TaskDraftDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write');
    const orgId = ctx.org.id;
    const settings = await this.planSettings(ctx);
    const plan = shapePlan(proposed, settings);
    assertPlanDependencies(plan.tasks);
    const draft = await withTenant(this.db, orgId, async (tx) => {
      await this.validateLinks(tx, ctx, orgId, {
        projectId: plan.projectId ?? null,
        releaseId: plan.releaseId ?? null,
        ownerId: plan.ownerId ?? null,
      });
      await this.validatePlanTasks(tx, orgId, plan.tasks);
      await this.assertDraftRoom(tx, orgId);
      return this.saveDraft(tx, ctx, origin, {
        kind: 'EVENT_PLAN',
        title: plan.name,
        description: plan.description ?? null,
        projectId: plan.projectId ?? null,
        payload: { kind: 'EVENT_PLAN', plan },
      });
    });
    return this.autoAccept(ctx, draft, origin, settings);
  }

  /**
   * An AI tool proposes tasks toward one objective inside work that already exists: an experience,
   * a release or an event. Accepting needs task.write only; it creates tasks, nothing else.
   */
  async draftWorkPlan(
    ctx: MembershipContext,
    proposed: WorkPlan,
    origin: DraftOrigin,
  ): Promise<TaskDraftDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write');
    const orgId = ctx.org.id;
    const settings = await this.planSettings(ctx);
    const plan = shapePlan(proposed, settings);
    assertPlanDependencies(plan.tasks);
    const draft = await withTenant(this.db, orgId, async (tx) => {
      await this.validateLinks(tx, ctx, orgId, {
        projectId: plan.projectId ?? null,
        releaseId: plan.releaseId ?? null,
        eventId: plan.eventId ?? null,
      });
      await this.validatePlanTasks(tx, orgId, plan.tasks);
      await this.assertDraftRoom(tx, orgId);
      return this.saveDraft(tx, ctx, origin, {
        kind: 'WORK_PLAN',
        title: plan.name,
        description: plan.objective,
        projectId: plan.projectId ?? null,
        releaseId: plan.releaseId ?? null,
        eventId: plan.eventId ?? null,
        payload: { kind: 'WORK_PLAN', plan },
      });
    });
    return this.autoAccept(ctx, draft, origin, settings);
  }

  /** How the AI plans for this member: docs, assignee picks and "always allow". */
  async planSettings(ctx: MembershipContext): Promise<PlanSettingsDto> {
    const orgId = ctx.org.id;
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.memberPreference.findUnique({
        where: { orgId_userId: { orgId, userId: ctx.membership.userId } },
        select: { planDocs: true, planAssign: true, planAutoAccept: true },
      }),
    );
    return {
      docs: row?.planDocs ?? true,
      assign: row?.planAssign ?? 'SUGGEST',
      autoAccept: row?.planAutoAccept ?? false,
    };
  }

  /** The member's own choice. "Always allow" needs a role that could accept plans at all. */
  async setPlanSettings(
    ctx: MembershipContext,
    input: PlanSettingsDto,
    request: RequestMeta,
  ): Promise<PlanSettingsDto> {
    await this.authorizer.assertAllowed(
      ctx,
      input.autoAccept ? 'task.write' : 'task.read',
      {},
      request,
    );
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const data = {
      planDocs: input.docs,
      planAssign: input.assign,
      planAutoAccept: input.autoAccept,
    };
    await withTenant(this.db, orgId, async (tx) => {
      await tx.memberPreference.upsert({
        where: { orgId_userId: { orgId, userId } },
        create: { orgId, userId, ...data },
        update: data,
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId },
          action: 'ai_plan.settings_changed',
          targetType: 'user',
          targetId: userId,
          metadata: { docs: input.docs, assign: input.assign, autoAccept: input.autoAccept },
          request,
        },
        tx,
      );
    });
    return input;
  }

  /**
   * With "always allow" on, a plan shipLua's assistant drafted in the member's own conversation
   * is accepted at once, as that member and with their permissions. Anything their role cannot
   * accept, or that no longer fits, stays a draft for them to decide.
   */
  private async autoAccept(
    ctx: MembershipContext,
    draft: TaskDraftDto,
    origin: DraftOrigin,
    settings: PlanSettingsDto,
  ): Promise<TaskDraftDto> {
    const runId = origin.agentRunId;
    if (!settings.autoAccept || !runId) return draft;
    // "Always allow" never covers what the policy keeps behind a person's explicit approval.
    if (!mayAutoAccept(draft.kind, draft.payload)) return draft;
    const own = await withTenant(this.db, ctx.org.id, (tx) =>
      tx.agentRun.findFirst({
        where: {
          orgId: ctx.org.id,
          id: runId,
          actorId: ctx.membership.userId,
          conversationId: { not: null },
        },
        select: { id: true },
      }),
    );
    if (!own) return draft;
    try {
      const accepted = await this.acceptDraft(ctx, draft.id, {}, {}, true);
      return accepted.draft;
    } catch (error) {
      if (error instanceof AppError) return draft;
      throw error;
    }
  }

  /**
   * A person accepts a draft. A task draft becomes a task, an update changes its task, and a plan
   * creates its release or event with the tasks. Everything made is theirs, not the tool's.
   */
  async acceptDraft(
    ctx: MembershipContext,
    draftId: string,
    input: AcceptTaskDraftRequest,
    request: RequestMeta,
    auto = false,
  ): Promise<{ draft: TaskDraftDto; task: TaskDetailDto | null }> {
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    const peek = await withTenant(this.db, orgId, (tx) =>
      tx.taskDraft.findFirst({
        where: { id: draftId, orgId, ...optionalGameWhere(ctx) },
        select: { kind: true, payload: true },
      }),
    );
    if (!peek) throw new AppError('not_found', DRAFT_NOT_FOUND);
    // Deciding is a human-only approval; a plan makes a release or an event too, so it needs
    // that permission as well. The list comes from the policy, not from the UI.
    for (const action of draftActions(peek.kind, peek.payload)) {
      await this.authorizer.assertAllowed(ctx, action, {}, request);
    }
    return withTenant(this.db, orgId, async (tx) => {
      const draft = await this.lockPendingDraft(tx, orgId, draftId);
      const payload = draft.payload === null ? null : TaskDraftPayloadSchema.parse(draft.payload);
      let taskId: string | null = null;
      const decided: Prisma.TaskDraftUncheckedUpdateInput = {};
      const metadata: Record<string, string | number | null> = { kind: draft.kind };
      if (auto) metadata.via = 'always_allow';
      const conversationId = await this.runConversation(tx, orgId, draft.agentRunId);
      const origin = { agentRunId: draft.agentRunId, conversationId };

      if (draft.kind === 'TASK' || payload === null) {
        // The experience, release or event may have gone since the draft was made.
        await this.validateLinks(tx, ctx, orgId, draft);
        let findingId = draft.findingId;
        if (findingId) {
          const taken = await tx.task.findFirst({
            where: { orgId, findingId },
            select: { id: true },
          });
          if (taken) findingId = null;
        }
        taskId = await this.insertTask(tx, ctx, {
          title: input.title ?? draft.title,
          description: draft.description,
          status: 'TODO',
          priority: input.priority ?? draft.priority,
          assigneeId: null,
          dueDate: null,
          labels: ['ai-draft'],
          projectId: draft.projectId,
          releaseId: draft.releaseId,
          eventId: draft.eventId,
          findingId,
          conversationId,
        });
        decided.taskId = taskId;
      } else if (payload.kind === 'TASK_UPDATE') {
        const task = draft.targetTaskId
          ? await tx.task.findFirst({ where: { id: draft.targetTaskId, orgId } })
          : null;
        if (!task) {
          throw new AppError(
            'conflict',
            'The task this would change no longer exists. Dismiss it.',
          );
        }
        await this.validateLinks(tx, ctx, orgId, payload.changes);
        await this.applyTaskUpdate(tx, ctx, task, payload.changes);
        taskId = task.id;
        decided.taskId = task.id;
      } else if (payload.kind === 'RELEASE_PLAN') {
        const plan = payload.plan;
        await this.validateLinks(tx, ctx, orgId, { projectId: plan.projectId ?? null });
        await this.validatePlanTasks(tx, orgId, plan.tasks);
        const update = plan.update;
        const release = await this.insertRelease(
          tx,
          ctx,
          {
            name: plan.name,
            description: update
              ? updateDescription(plan.description ?? null, update)
              : (plan.description ?? null),
            // The go-live day as the plan wrote it, in its own offset.
            targetDate: plan.targetDate ?? update?.releaseAt.slice(0, 10) ?? null,
            projectId: plan.projectId ?? null,
          },
          request,
        );
        const docIds = await this.insertPlanDocs(tx, ctx, plan.docs, input.docs, {
          projectId: plan.projectId ?? null,
          releaseId: release.id,
          eventId: null,
          ...origin,
        });
        decided.createdDocIds = docIds;
        decided.createdTaskIds = await this.insertPlanTasks(tx, ctx, plan.tasks, input, {
          projectId: plan.projectId ?? null,
          releaseId: release.id,
          eventId: null,
          docId: docIds[0] ?? null,
          conversationId,
        });
        decided.releaseId = release.id;
        metadata.releaseId = release.id;
        if (update?.preUpdateEvent) {
          const lead = update.preUpdateEvent;
          const event = await this.insertEvent(
            tx,
            ctx,
            {
              name: lead.name,
              description: `Lead-up to the update "${plan.name}".`,
              startsAt: lead.startsAt,
              endsAt: lead.endsAt,
              projectId: plan.projectId ?? null,
              releaseId: release.id,
              ownerId: null,
              promotionPlan: lead.promotionPlan ?? null,
              remindBeforeMinutes: 1440,
            },
            request,
          );
          decided.eventId = event.id;
          metadata.eventId = event.id;
        }
      } else if (payload.kind === 'WORK_PLAN') {
        const plan = payload.plan;
        await this.validateLinks(tx, ctx, orgId, {
          projectId: plan.projectId ?? null,
          releaseId: plan.releaseId ?? null,
          eventId: plan.eventId ?? null,
        });
        await this.validatePlanTasks(tx, orgId, plan.tasks);
        const docIds = await this.insertPlanDocs(tx, ctx, plan.docs, input.docs, {
          projectId: plan.projectId ?? null,
          releaseId: plan.releaseId ?? null,
          eventId: plan.eventId ?? null,
          ...origin,
        });
        decided.createdDocIds = docIds;
        const created = await this.insertPlanTasks(tx, ctx, plan.tasks, input, {
          projectId: plan.projectId ?? null,
          releaseId: plan.releaseId ?? null,
          eventId: plan.eventId ?? null,
          docId: docIds[0] ?? null,
          conversationId,
        });
        decided.createdTaskIds = created;
        metadata.steps = created.filter(Boolean).length;
      } else {
        const plan = payload.plan;
        await this.validateLinks(tx, ctx, orgId, {
          projectId: plan.projectId ?? null,
          releaseId: plan.releaseId ?? null,
          ownerId: plan.ownerId ?? null,
        });
        await this.validatePlanTasks(tx, orgId, plan.tasks);
        const event = await this.insertEvent(
          tx,
          ctx,
          {
            name: plan.name,
            description: plan.description ?? null,
            startsAt: plan.startsAt,
            endsAt: plan.endsAt,
            projectId: plan.projectId ?? null,
            releaseId: plan.releaseId ?? null,
            ownerId: plan.ownerId ?? null,
            promotionPlan: plan.promotionPlan ?? null,
            remindBeforeMinutes: 1440,
          },
          request,
        );
        const docIds = await this.insertPlanDocs(tx, ctx, plan.docs, input.docs, {
          projectId: plan.projectId ?? null,
          releaseId: plan.releaseId ?? null,
          eventId: event.id,
          ...origin,
        });
        decided.createdDocIds = docIds;
        decided.createdTaskIds = await this.insertPlanTasks(tx, ctx, plan.tasks, input, {
          projectId: plan.projectId ?? null,
          releaseId: null,
          eventId: event.id,
          docId: docIds[0] ?? null,
          conversationId,
        });
        decided.eventId = event.id;
        metadata.eventId = event.id;
      }

      const updated = await tx.taskDraft.update({
        where: { id: draft.id },
        data: {
          ...decided,
          status: 'ACCEPTED',
          decidedById: ctx.membership.userId,
          decidedAt: this.clock(),
        },
      });
      if (taskId) metadata.taskId = taskId;
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'task_draft.accepted',
          targetType: 'task_draft',
          targetId: draft.id,
          metadata,
          request,
        },
        tx,
      );
      const [dto] = await this.draftDtos(tx, orgId, [updated]);
      return {
        draft: dto!,
        task: taskId ? await this.detail(tx, orgId, taskId, ctx.membership.userId) : null,
      };
    });
  }

  async dismissDraft(ctx: MembershipContext, draftId: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, DECIDE_ACTION, {}, request);
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const draft = await this.lockPendingDraft(tx, orgId, draftId);
      if (!canSeeOptionalGame(ctx, draft.projectId))
        throw new AppError('not_found', DRAFT_NOT_FOUND);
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
        where: { orgId, ...optionalGameWhere(ctx) },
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
      const release = await tx.release.findFirst({
        where: { id: releaseId, orgId, ...optionalGameWhere(ctx) },
      });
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
      await this.validateLinks(tx, ctx, orgId, { projectId: input.projectId ?? null });
      const release = await this.insertRelease(
        tx,
        ctx,
        {
          name: input.name,
          description: input.description ?? null,
          targetDate: input.targetDate ?? null,
          projectId: input.projectId ?? null,
        },
        request,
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
      const release = await tx.release.findFirst({
        where: { id: releaseId, orgId, ...optionalGameWhere(ctx) },
      });
      if (!release) throw new AppError('not_found', RELEASE_NOT_FOUND);
      if (input.projectId !== undefined) {
        await this.validateLinks(tx, ctx, orgId, { projectId: input.projectId });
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

  // ───────────── LiveOps events ─────────────

  async listEvents(
    ctx: MembershipContext,
    query: LiveOpsEventListQuery = {},
  ): Promise<LiveOpsEventDto[]> {
    await this.authorizer.assertAllowed(ctx, 'liveops.read');
    const orgId = ctx.org.id;
    const where: Prisma.LiveOpsEventWhereInput = { orgId, ...optionalGameWhere(ctx) };
    if (query.from) where.endsAt = { gte: new Date(query.from) };
    if (query.to) where.startsAt = { lte: new Date(query.to) };
    if (query.projectId) where.projectId = query.projectId;
    return withTenant(this.db, orgId, async (tx) => {
      const events = await tx.liveOpsEvent.findMany({
        where,
        orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }],
        take: 500,
      });
      return this.eventDtos(tx, orgId, events);
    });
  }

  async getEvent(ctx: MembershipContext, eventId: string): Promise<LiveOpsEventDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'liveops.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const visible = await tx.liveOpsEvent.findFirst({
        where: { id: eventId, orgId, ...optionalGameWhere(ctx) },
        select: { id: true },
      });
      if (!visible) throw new AppError('not_found', EVENT_NOT_FOUND);
      return this.eventDetail(tx, orgId, eventId);
    });
  }

  async createEvent(
    ctx: MembershipContext,
    input: CreateLiveOpsEventRequest,
    request: RequestMeta,
  ): Promise<LiveOpsEventDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'liveops.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.validateLinks(tx, ctx, orgId, {
        projectId: input.projectId ?? null,
        releaseId: input.releaseId ?? null,
        ownerId: input.ownerId ?? null,
      });
      const event = await this.insertEvent(
        tx,
        ctx,
        {
          name: input.name,
          description: input.description ?? null,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          projectId: input.projectId ?? null,
          releaseId: input.releaseId ?? null,
          ownerId: input.ownerId ?? null,
          promotionPlan: input.promotionPlan ?? null,
          remindBeforeMinutes: input.remindBeforeMinutes ?? null,
        },
        request,
      );
      return this.eventDetail(tx, orgId, event.id);
    });
  }

  async updateEvent(
    ctx: MembershipContext,
    eventId: string,
    input: UpdateLiveOpsEventRequest,
    request: RequestMeta,
  ): Promise<LiveOpsEventDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'liveops.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const event = await tx.liveOpsEvent.findFirst({
        where: { id: eventId, orgId, ...optionalGameWhere(ctx) },
      });
      if (!event) throw new AppError('not_found', EVENT_NOT_FOUND);
      await this.validateLinks(tx, ctx, orgId, {
        projectId: input.projectId ?? null,
        releaseId: input.releaseId ?? null,
        ownerId: input.ownerId ?? null,
      });
      const startsAt = input.startsAt ? new Date(input.startsAt) : event.startsAt;
      const endsAt = input.endsAt ? new Date(input.endsAt) : event.endsAt;
      if (endsAt <= startsAt) {
        throw new AppError('validation_failed', 'The event must end after it starts.', [
          { path: 'endsAt', message: 'Ends before it starts' },
        ]);
      }
      const data: Prisma.LiveOpsEventUncheckedUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.description !== undefined) data.description = input.description || null;
      if (input.promotionPlan !== undefined) data.promotionPlan = input.promotionPlan || null;
      if (input.review !== undefined) data.review = input.review || null;
      if (input.projectId !== undefined) data.projectId = input.projectId;
      if (input.releaseId !== undefined) data.releaseId = input.releaseId;
      if (input.ownerId !== undefined) data.ownerId = input.ownerId;
      if (input.status !== undefined) data.status = input.status;
      const moved =
        startsAt.getTime() !== event.startsAt.getTime() ||
        endsAt.getTime() !== event.endsAt.getTime();
      if (moved) {
        data.startsAt = startsAt;
        data.endsAt = endsAt;
      }
      if (input.remindBeforeMinutes !== undefined) {
        data.remindBeforeMinutes = input.remindBeforeMinutes;
      }
      if (moved || input.remindBeforeMinutes !== undefined) data.remindedAt = null;
      await tx.liveOpsEvent.update({ where: { id: event.id }, data });
      if (moved || (input.status !== undefined && input.status !== event.status)) {
        await this.audit.record(
          {
            orgId,
            actor: { type: 'USER', userId: ctx.membership.userId },
            action: 'liveops_event.updated',
            targetType: 'liveops_event',
            targetId: event.id,
            metadata: {
              fromStatus: event.status,
              toStatus: input.status ?? event.status,
              fromStart: event.startsAt.toISOString(),
              toStart: startsAt.toISOString(),
            },
            request,
          },
          tx,
        );
      }
      return this.eventDetail(tx, orgId, event.id);
    });
  }

  /** Deletes an event. Its tasks stay on the board, unlinked. */
  async deleteEvent(ctx: MembershipContext, eventId: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'liveops.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const event = await tx.liveOpsEvent.findFirst({
        where: { id: eventId, orgId, ...optionalGameWhere(ctx) },
      });
      if (!event) throw new AppError('not_found', EVENT_NOT_FOUND);
      await tx.task.updateMany({ where: { orgId, eventId }, data: { eventId: null } });
      await tx.conversation.updateMany({ where: { orgId, eventId }, data: { eventId: null } });
      await tx.doc.updateMany({ where: { orgId, eventId }, data: { eventId: null } });
      await tx.liveOpsEvent.delete({ where: { id: event.id } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'liveops_event.deleted',
          targetType: 'liveops_event',
          targetId: event.id,
          metadata: { name: event.name },
          request,
        },
        tx,
      );
    });
  }

  /** Moves an event and the due dates of its unfinished tasks by whole days. */
  async shiftEvent(
    ctx: MembershipContext,
    eventId: string,
    input: ShiftEventTasksRequest,
    request: RequestMeta,
  ): Promise<LiveOpsEventDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'liveops.manage', {}, request);
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    const orgId = ctx.org.id;
    const ms = input.days * 86_400_000;
    return withTenant(this.db, orgId, async (tx) => {
      const event = await tx.liveOpsEvent.findFirst({
        where: { id: eventId, orgId, ...optionalGameWhere(ctx) },
      });
      if (!event) throw new AppError('not_found', EVENT_NOT_FOUND);
      if (event.status !== 'PLANNED') {
        throw new AppError('conflict', 'Only planned events can be moved.');
      }
      await tx.liveOpsEvent.update({
        where: { id: event.id },
        data: {
          startsAt: new Date(event.startsAt.getTime() + ms),
          endsAt: new Date(event.endsAt.getTime() + ms),
          remindedAt: null,
        },
      });
      const tasks = await tx.task.findMany({
        where: { orgId, eventId, status: { in: [...OPEN_TASK_STATUSES] }, dueDate: { not: null } },
        select: { id: true, dueDate: true },
      });
      for (const task of tasks) {
        const from = toDateString(task.dueDate!);
        const to = addDays(from, input.days);
        await tx.task.update({ where: { id: task.id }, data: { dueDate: fromDateString(to) } });
        await this.recordEvent(tx, ctx, task.id, 'due_date', { from, to });
      }
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'liveops_event.updated',
          targetType: 'liveops_event',
          targetId: event.id,
          metadata: { shiftedDays: input.days, tasksMoved: tasks.length },
          request,
        },
        tx,
      );
      return this.eventDetail(tx, orgId, event.id);
    });
  }

  private async insertEvent(
    tx: TransactionClient,
    ctx: MembershipContext,
    input: {
      name: string;
      description: string | null;
      startsAt: string;
      endsAt: string;
      projectId: string | null;
      releaseId: string | null;
      ownerId: string | null;
      promotionPlan: string | null;
      remindBeforeMinutes: number | null;
    },
    request: RequestMeta,
  ): Promise<LiveOpsEvent> {
    const orgId = ctx.org.id;
    const count = await tx.liveOpsEvent.count({ where: { orgId } });
    if (count >= MAX_EVENTS) {
      throw new AppError('plan_limit_reached', `A studio can keep up to ${MAX_EVENTS} events.`);
    }
    const event = await tx.liveOpsEvent.create({
      data: {
        id: uuidv7(),
        orgId,
        name: input.name,
        description: input.description || null,
        startsAt: new Date(input.startsAt),
        endsAt: new Date(input.endsAt),
        projectId: input.projectId,
        releaseId: input.releaseId,
        ownerId: input.ownerId,
        promotionPlan: input.promotionPlan || null,
        remindBeforeMinutes: input.remindBeforeMinutes,
        createdById: ctx.membership.userId,
      },
    });
    await this.audit.record(
      {
        orgId,
        actor: { type: 'USER', userId: ctx.membership.userId },
        action: 'liveops_event.created',
        targetType: 'liveops_event',
        targetId: event.id,
        request,
      },
      tx,
    );
    return event;
  }

  /** Throws "not found" for a task in a game outside the member's teams. */
  private async assertTaskVisible(
    tx: TransactionClient,
    ctx: MembershipContext,
    taskId: string,
  ): Promise<void> {
    const task = await tx.task.findFirst({
      where: { id: taskId, orgId: ctx.org.id, ...optionalGameWhere(ctx) },
      select: { id: true },
    });
    if (!task) throw new AppError('not_found', TASK_NOT_FOUND);
  }

  private async eventDetail(
    tx: TransactionClient,
    orgId: string,
    eventId: string,
  ): Promise<LiveOpsEventDetailDto> {
    const event = await tx.liveOpsEvent.findFirst({ where: { id: eventId, orgId } });
    if (!event) throw new AppError('not_found', EVENT_NOT_FOUND);
    const tasks = await tx.task.findMany({
      where: { orgId, eventId },
      include: taskInclude,
      take: 1000,
    });
    const names = await this.names(
      tx,
      tasks.map((task) => task.assigneeId),
    );
    const [dto] = await this.eventDtos(tx, orgId, [event], tasks);
    return { ...dto!, tasks: tasks.map((task) => toSummary(task, names)).sort(sortForBoard) };
  }

  private async eventDtos(
    tx: TransactionClient,
    orgId: string,
    events: LiveOpsEvent[],
    preloaded?: TaskRow[],
  ): Promise<LiveOpsEventDto[]> {
    if (events.length === 0) return [];
    const now = this.clock();
    const today = resolveToday(undefined, now);
    const ids = (pick: (e: LiveOpsEvent) => string | null) => [
      ...new Set(events.map(pick).filter((v): v is string => v !== null)),
    ];
    const [tasks, projects, releases] = await Promise.all([
      preloaded ??
        tx.task.findMany({
          where: { orgId, eventId: { in: events.map((event) => event.id) } },
          include: taskInclude,
        }),
      tx.project.findMany({
        where: { orgId, id: { in: ids((e) => e.projectId) } },
        select: { id: true, name: true },
      }),
      tx.release.findMany({
        where: { orgId, id: { in: ids((e) => e.releaseId) } },
        select: { id: true, name: true },
      }),
    ]);
    const owners = await this.names(
      tx,
      events.map((event) => event.ownerId),
    );
    const p = new Map(projects.map((x) => [x.id, x]));
    const r = new Map(releases.map((x) => [x.id, x]));
    return events.map((event) => {
      const mine = tasks.filter((task) => task.eventId === event.id).map(toFacts);
      const nextDeadline =
        mine
          .filter((task) => isOpen(task.status) && task.dueDate !== null)
          .map((task) => task.dueDate!)
          .sort()[0] ?? null;
      return {
        id: event.id,
        name: event.name,
        description: event.description,
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt.toISOString(),
        status: event.status,
        phase: eventPhase(event, now),
        project: event.projectId ? (p.get(event.projectId) ?? null) : null,
        release: event.releaseId ? (r.get(event.releaseId) ?? null) : null,
        owner: event.ownerId
          ? { userId: event.ownerId, displayName: owners.get(event.ownerId) ?? 'Former member' }
          : null,
        promotionPlan: event.promotionPlan,
        review: event.review,
        remindBeforeMinutes: event.remindBeforeMinutes,
        remindedAt: iso(event.remindedAt),
        readiness: computeReadiness(mine, today),
        nextDeadline,
        createdAt: event.createdAt.toISOString(),
      };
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
            where: { orgId, status: { in: [...OPEN_TASK_STATUSES] }, ...optionalGameWhere(ctx) },
            include: taskInclude,
            take: 5000,
          }),
          tx.task.count({
            where: {
              orgId,
              status: 'DONE',
              completedAt: { gte: weekAgo },
              ...optionalGameWhere(ctx),
            },
          }),
          tx.release.findMany({
            where: { orgId, status: { in: ['PLANNED', 'IN_PROGRESS'] }, ...optionalGameWhere(ctx) },
            orderBy: [{ targetDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
            take: 20,
          }),
          tx.finding.findMany({
            where: {
              orgId,
              severity: 'CRITICAL',
              status: { in: ['OPEN', 'ACKNOWLEDGED'] },
              project: { deletedAt: null, status: 'ACTIVE' },
              ...gameWhere(ctx),
            },
            include: { project: { select: { name: true } } },
            orderBy: { lastSeenAt: 'desc' },
            take: 20,
          }),
          tx.taskEvent.findMany({
            where: { orgId, task: optionalGameWhere(ctx) },
            orderBy: { createdAt: 'desc' },
            take: 15,
            include: { task: { select: { id: true, number: true, title: true } } },
          }),
          tx.task.findMany({
            where: {
              orgId,
              status: 'DONE',
              completedAt: { gte: trendStart },
              ...optionalGameWhere(ctx),
            },
            select: { completedAt: true },
          }),
          // Findings closed before the window never show, so the last point equals today's count.
          tx.finding.findMany({
            where: {
              orgId,
              severity: 'CRITICAL',
              project: { deletedAt: null, status: 'ACTIVE' },
              ...gameWhere(ctx),
              OR: [
                { status: { in: ['OPEN', 'ACKNOWLEDGED'] } },
                { resolvedAt: { gte: trendStart } },
              ],
            },
            select: { firstSeenAt: true, resolvedAt: true, status: true },
          }),
        ]);

      const releaseTasks = await tx.task.findMany({
        where: {
          orgId,
          releaseId: { in: releases.map((release) => release.id) },
          ...optionalGameWhere(ctx),
        },
        include: taskInclude,
      });
      const now = this.clock();
      const soonEvents = await tx.liveOpsEvent.findMany({
        where: {
          orgId,
          status: 'PLANNED',
          ...optionalGameWhere(ctx),
          startsAt: { lte: new Date(now.getTime() + 14 * 86_400_000) },
          endsAt: { gte: new Date(now.getTime() - 14 * 86_400_000) },
        },
        orderBy: { startsAt: 'asc' },
        take: 20,
      });
      const eventDtos = await this.eventDtos(tx, orgId, soonEvents);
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
          events: soonEvents.map((event, i) => ({ ...event, readiness: eventDtos[i]!.readiness })),
          now,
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
      eventId?: string | null;
      findingId: string | null;
      docId?: string | null;
      conversationId?: string | null;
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
        eventId: input.eventId ?? null,
        findingId: input.findingId,
        docId: input.docId ?? null,
        conversationId: input.conversationId ?? null,
        rank: (await this.endRank(tx, orgId, input.status)) ?? 0,
        createdById: ctx.membership.userId,
        createdByType: 'USER',
        completedAt: finished ? this.clock() : null,
      },
    });
    await this.recordEvent(tx, ctx, id, 'created', input.findingId ? { from: 'finding' } : null);
    return id;
  }

  /** Applies changes to a task and records each one on its timeline. Links are checked first. */
  private async applyTaskUpdate(
    tx: TransactionClient,
    ctx: MembershipContext,
    task: Task,
    input: UpdateTaskRequest,
  ): Promise<void> {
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
        data.rank = (await this.endRank(tx, ctx.org.id, input.status)) ?? 0;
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
    if (input.eventId !== undefined && input.eventId !== task.eventId) {
      data.eventId = input.eventId;
      change('event', task.eventId, input.eventId);
    }
    if (input.docId !== undefined && input.docId !== task.docId) {
      data.docId = input.docId;
      change('doc', task.docId, input.docId);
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
  }

  private async insertRelease(
    tx: TransactionClient,
    ctx: MembershipContext,
    input: {
      name: string;
      description: string | null;
      targetDate: string | null;
      projectId: string | null;
    },
    request: RequestMeta,
  ): Promise<Release> {
    const orgId = ctx.org.id;
    const release = await tx.release.create({
      data: {
        id: uuidv7(),
        orgId,
        name: input.name,
        description: input.description || null,
        targetDate: input.targetDate ? fromDateString(input.targetDate) : null,
        projectId: input.projectId,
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
    return release;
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
    const [projects, releases, users, tasks, events] = await Promise.all([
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
        where: {
          orgId,
          id: {
            in: [
              ...ids((r) => r.taskId),
              ...ids((r) => r.targetTaskId),
              ...new Set(rows.flatMap((r) => r.createdTaskIds.filter(Boolean))),
            ],
          },
        },
        select: { id: true, number: true, title: true, status: true },
      }),
      tx.liveOpsEvent.findMany({
        where: { orgId, id: { in: ids((r) => r.eventId) } },
        select: { id: true, name: true },
      }),
    ]);
    const docIds = [...new Set(rows.flatMap((r) => r.createdDocIds))];
    const docs = docIds.length
      ? await tx.doc.findMany({
          where: { orgId, id: { in: docIds }, archivedAt: null },
          select: { id: true, title: true, kind: true },
        })
      : [];
    const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
    const d = byId(docs);
    const p = byId(projects);
    const rel = byId(releases);
    const u = byId(users);
    const t = byId(tasks);
    const ev = byId(events);
    return rows.map((row) => {
      const parsed = row.payload === null ? null : TaskDraftPayloadSchema.safeParse(row.payload);
      const payload: TaskDraftPayload | null = parsed?.success ? parsed.data : null;
      const release = row.releaseId ? (rel.get(row.releaseId) ?? null) : null;
      const event = row.eventId ? (ev.get(row.eventId) ?? null) : null;
      const accepted = row.status === 'ACCEPTED';
      return {
        id: row.id,
        kind: row.kind,
        payload,
        targetTask: row.targetTaskId ? (t.get(row.targetTaskId) ?? null) : null,
        event,
        created:
          accepted && row.kind === 'RELEASE_PLAN' && release
            ? { type: 'release' as const, ...release }
            : accepted && row.kind === 'EVENT_PLAN' && event
              ? { type: 'event' as const, ...event }
              : null,
        title: row.title,
        description: row.description,
        priority: row.priority,
        project: row.projectId ? (p.get(row.projectId) ?? null) : null,
        release,
        findingId: row.findingId,
        source: row.source,
        agentRunId: row.agentRunId,
        status: row.status,
        proposedBy: u.get(row.proposedById) ?? {
          id: row.proposedById,
          displayName: 'Former member',
        },
        taskNumber: row.taskId ? (t.get(row.taskId)?.number ?? null) : null,
        createdTasks: row.createdTaskIds.map((id) => (id ? (t.get(id) ?? null) : null)),
        createdDocs: row.createdDocIds.flatMap((id) => (d.get(id) ? [d.get(id)!] : [])),
        createdAt: row.createdAt.toISOString(),
      };
    });
  }

  private async assertDraftRoom(tx: TransactionClient, orgId: string): Promise<void> {
    const pending = await tx.taskDraft.count({ where: { orgId, status: 'PENDING' } });
    if (pending >= MAX_PENDING_DRAFTS) {
      throw new AppError(
        'plan_limit_reached',
        `There are already ${MAX_PENDING_DRAFTS} drafts waiting. Review them in shipLua first.`,
      );
    }
  }

  private async saveDraft(
    tx: TransactionClient,
    ctx: MembershipContext,
    origin: DraftOrigin,
    data: {
      kind: 'TASK_UPDATE' | 'RELEASE_PLAN' | 'EVENT_PLAN' | 'WORK_PLAN';
      title: string;
      description: string | null;
      projectId: string | null;
      releaseId?: string | null;
      eventId?: string | null;
      targetTaskId?: string;
      payload: TaskDraftPayload;
    },
  ): Promise<TaskDraftDto> {
    const orgId = ctx.org.id;
    const id = uuidv7();
    const row = await tx.taskDraft.create({
      data: {
        id,
        orgId,
        kind: data.kind,
        payload: data.payload,
        targetTaskId: data.targetTaskId ?? null,
        title: data.title,
        description: data.description,
        projectId: data.projectId,
        releaseId: data.releaseId ?? null,
        eventId: data.eventId ?? null,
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
          ? { via: 'agent', agentRunId: origin.agentRunId, kind: data.kind }
          : { via: 'mcp', tokenId: origin.tokenId ?? null, kind: data.kind },
      },
      tx,
    );
    const [dto] = await this.draftDtos(tx, orgId, [row]);
    return dto!;
  }

  /** Plan tasks may only be assigned to members. */
  private async validatePlanTasks(
    tx: TransactionClient,
    orgId: string,
    tasks: readonly PlanTask[],
  ): Promise<void> {
    for (const assigneeId of new Set(tasks.map((task) => task.assigneeId).filter(Boolean))) {
      await this.validateLinks(tx, { games: null }, orgId, { assigneeId: assigneeId ?? null });
    }
  }

  /**
   * Creates a plan's tasks, only the chosen steps when a person picked some, and links each to the
   * earlier steps it depends on when both were created. Returns the task id per step ("" when the
   * step was left out), so the plan can show each step's live status later.
   */
  private async insertPlanTasks(
    tx: TransactionClient,
    ctx: MembershipContext,
    tasks: readonly PlanTask[],
    input: AcceptTaskDraftRequest,
    links: {
      projectId: string | null;
      releaseId: string | null;
      eventId: string | null;
      docId: string | null;
      conversationId: string | null;
    },
  ): Promise<string[]> {
    const steps = input.steps;
    const chosen = steps ? new Set(steps) : null;
    if (chosen && [...chosen].some((step) => step > tasks.length)) {
      throw new AppError('validation_failed', 'That plan has fewer steps.', [
        { path: 'steps', message: `Pick steps 1 to ${tasks.length}` },
      ]);
    }
    const orgId = ctx.org.id;
    // A person's own pick wins, then "don't assign", then the plan's suggestion.
    const picked = new Map((input.assignees ?? []).map((item) => [item.step, item.assigneeId]));
    for (const assigneeId of new Set([...picked.values()].filter(Boolean))) {
      await this.validateLinks(tx, { games: null }, orgId, { assigneeId: assigneeId ?? null });
    }
    const assigneeFor = (step: number, task: PlanTask) =>
      picked.has(step)
        ? (picked.get(step) ?? null)
        : input.assign === 'NONE'
          ? null
          : (task.assigneeId ?? null);
    const titles = new Map((input.titles ?? []).map((item) => [item.step, item.title]));
    const ids: string[] = [];
    for (const [index, task] of tasks.entries()) {
      if (chosen && !chosen.has(index + 1)) {
        ids.push('');
        continue;
      }
      ids.push(
        await this.insertTask(tx, ctx, {
          title: titles.get(index + 1)?.trim() || task.title,
          description: task.description ?? null,
          status: 'TODO',
          priority: task.priority ?? 'NONE',
          assigneeId: assigneeFor(index + 1, task),
          dueDate: task.dueDate ?? null,
          labels: task.category ? ['ai-draft', task.category.toLowerCase()] : ['ai-draft'],
          findingId: null,
          ...links,
        }),
      );
    }
    for (const [index, task] of tasks.entries()) {
      const taskId = ids[index];
      if (!taskId) continue;
      for (const step of new Set(task.dependsOn ?? [])) {
        const blockedById = ids[step - 1];
        if (!blockedById || blockedById === taskId) continue;
        await tx.taskDependency.create({ data: { orgId, taskId, blockedById } });
      }
    }
    return ids;
  }

  /**
   * Saves the docs a plan offered, the ones a person kept, linked to what the plan made and to
   * the conversation it came from. Returns their ids in plan order; the first is the one its
   * tasks link to.
   */
  private async insertPlanDocs(
    tx: TransactionClient,
    ctx: MembershipContext,
    docs: readonly PlanDoc[] | undefined,
    keep: readonly number[] | undefined,
    links: {
      projectId: string | null;
      releaseId: string | null;
      eventId: string | null;
      agentRunId: string | null;
      conversationId: string | null;
    },
  ): Promise<string[]> {
    if (!docs?.length) return [];
    if (!roleCan(ctx.membership.role, 'project.notes')) return [];
    const chosen = keep ? new Set(keep) : null;
    const ids: string[] = [];
    for (const [index, doc] of docs.entries()) {
      if (chosen && !chosen.has(index + 1)) continue;
      const id = uuidv7();
      await tx.doc.create({
        data: {
          id,
          orgId: ctx.org.id,
          kind: doc.kind,
          title: doc.title,
          body: doc.body,
          ...links,
          createdById: ctx.membership.userId,
          updatedById: ctx.membership.userId,
        },
      });
      ids.push(id);
    }
    return ids;
  }

  /** The conversation a shipLua run answered, when it still exists. */
  private async runConversation(
    tx: TransactionClient,
    orgId: string,
    agentRunId: string | null,
  ): Promise<string | null> {
    if (!agentRunId) return null;
    const run = await tx.agentRun.findFirst({
      where: { orgId, id: agentRunId },
      select: { conversationId: true },
    });
    return run?.conversationId ?? null;
  }

  private async validateLinks(
    tx: TransactionClient,
    scope: { games: GameScope },
    orgId: string,
    input: {
      assigneeId?: string | null;
      projectId?: string | null;
      releaseId?: string | null;
      eventId?: string | null;
      ownerId?: string | null;
      docId?: string | null;
    },
  ): Promise<void> {
    if (input.docId) {
      const doc = await tx.doc.findFirst({
        where: { orgId, id: input.docId, archivedAt: null, ...optionalGameWhere(scope) },
        select: { id: true },
      });
      if (!doc) {
        throw new AppError('validation_failed', 'That doc is not in the Library.', [
          { path: 'docId', message: 'Unknown doc' },
        ]);
      }
    }
    if (input.ownerId) {
      const owner = await tx.membership.findFirst({
        where: { orgId, userId: input.ownerId },
        select: { id: true },
      });
      if (!owner) {
        throw new AppError('validation_failed', 'The owner must be someone in this studio.', [
          { path: 'ownerId', message: 'Not a member' },
        ]);
      }
    }
    if (input.eventId) {
      const event = await tx.liveOpsEvent.findFirst({
        where: { orgId, id: input.eventId, ...optionalGameWhere(scope) },
        select: { id: true },
      });
      if (!event) {
        throw new AppError('validation_failed', 'That event is not in this studio.', [
          { path: 'eventId', message: 'Unknown event' },
        ]);
      }
    }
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
        where: { orgId, id: input.projectId, deletedAt: null, ...projectWhere(scope) },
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
        where: { orgId, id: input.releaseId, ...optionalGameWhere(scope) },
        select: { id: true },
      });
      if (!release) {
        throw new AppError('validation_failed', 'That update is not in this studio.', [
          { path: 'releaseId', message: 'Unknown update' },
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
    viewerId: string,
  ): Promise<TaskDetailDto> {
    const task = await tx.task.findFirst({ where: { id: taskId, orgId }, include: taskInclude });
    if (!task) throw new AppError('not_found', TASK_NOT_FOUND);
    const [blockedBy, blocking, comments, events, finding, doc, conversation] = await Promise.all([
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
      task.docId
        ? tx.doc.findFirst({
            where: { orgId, id: task.docId, archivedAt: null },
            select: { id: true, title: true, kind: true },
          })
        : Promise.resolve(null),
      // Conversations are private: only the member who had it sees the link back.
      task.conversationId
        ? tx.conversation.findFirst({
            where: { orgId, id: task.conversationId, userId: viewerId },
            select: { id: true, title: true },
          })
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
      doc,
      conversation,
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

/** A step may only wait on an earlier step, which also rules out cycles. */
/** Applies the member's plan settings: no docs when they switched them off, no assignee picks. */
function shapePlan<T extends { tasks: PlanTask[]; docs?: PlanDoc[] | undefined }>(
  plan: T,
  settings: PlanSettingsDto,
): T {
  const { docs, ...rest } = plan;
  return {
    ...rest,
    ...(settings.docs && docs ? { docs } : {}),
    tasks:
      settings.assign === 'NONE'
        ? plan.tasks.map((task) => {
            const { assigneeId, ...unassigned } = task;
            void assigneeId;
            return unassigned;
          })
        : plan.tasks,
  } as T;
}

function assertPlanDependencies(tasks: readonly PlanTask[]): void {
  for (const [index, task] of tasks.entries()) {
    for (const step of task.dependsOn ?? []) {
      if (step > index) {
        throw new AppError('validation_failed', 'A plan step can only wait on an earlier step.', [
          {
            path: `tasks.${index}.dependsOn`,
            message: `Step ${index + 1} cannot wait on step ${step}`,
          },
        ]);
      }
    }
  }
}

/** Go-live checks a schema cannot make: in the future, and the lead-up ends by then. */
function assertUpdateDetails(update: UpdateDetails, now: Date): void {
  const live = Date.parse(update.releaseAt);
  if (live <= now.getTime()) {
    throw new AppError('validation_failed', 'The update must go live in the future.', [
      { path: 'update.releaseAt', message: 'Pick a time after now' },
    ]);
  }
  const lead = update.preUpdateEvent;
  if (lead && Date.parse(lead.endsAt) > live) {
    throw new AppError(
      'validation_failed',
      'The lead-up event must end when the update goes live.',
      [{ path: 'update.preUpdateEvent.endsAt', message: 'End it at or before releaseAt' }],
    );
  }
}

/** The release text keeps when it goes live, why then, and the codes, so nothing is lost. */
function updateDescription(description: string | null, update: UpdateDetails): string {
  const lines = [description ?? ''];
  lines.push(`Goes live: ${update.releaseAt}. ${update.timingReason}`);
  if (update.codes && update.codes.length > 0) {
    lines.push(`Codes: ${update.codes.map((code) => `${code.code} (${code.reward})`).join(', ')}`);
  }
  if (update.evidence && update.evidence.length > 0) {
    lines.push(`Based on:\n${update.evidence.map((line) => `- ${line}`).join('\n')}`);
  }
  return lines.filter(Boolean).join('\n\n').slice(0, 5000);
}
