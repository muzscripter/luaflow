import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  WORK_LOG_LIMITS,
  type CreateTaskRequest,
  type MakeWorkTasksRequest,
  type StartWork,
  type TaskDetailDto,
  type UpdateWork,
  type WorkItemDto,
  type WorkNoteDto,
  type WorkSessionDto,
  type WorkSessionListDto,
  type WorkSessionStatusDto,
} from '@luaflow/contracts';
import {
  withTenant,
  type DatabaseClient,
  type TransactionClient,
  type WorkSession,
} from '@luaflow/db';
import { optionalGameWhere, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import type { Authorizer } from './work.service.js';

/** Makes the tasks; WorkService in the app, so tasks get numbers, ranks and history as usual. */
export interface WorkTaskMaker {
  createTask(
    ctx: MembershipContext,
    input: CreateTaskRequest,
    request: RequestMeta,
  ): Promise<TaskDetailDto>;
}

export interface WorkSessionsOptions {
  clock?: () => Date;
}

/** Where a write came from: the AI tool's token, or the person on the website. */
export interface WorkWriter {
  source: string;
  tokenId: string | null;
}

const NOT_FOUND = 'That work session was not found.';
type Status = WorkSession['status'];

/**
 * The work log: a coding agent records what it does for its owner, so they can pick it up later or
 * archive it. Agents write sessions directly (muz's call, 2026-10-27), but only their owner's own
 * sessions, and this service never edits a task. What is left becomes new tasks only when the owner
 * clicks "Make tasks" or has turned on "Always allow" (autoTasks), and only with task.write.
 */
export class WorkSessionsService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: Authorizer,
    private readonly tasks: WorkTaskMaker,
    options: WorkSessionsOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async start(
    ctx: MembershipContext,
    input: StartWork,
    writer: WorkWriter,
  ): Promise<WorkSessionDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const now = this.clock();
    const id = uuidv7();
    await withTenant(this.db, orgId, async (tx) => {
      await this.checkLinks(tx, orgId, input.projectId ?? null, input.releaseId ?? null);
      await this.makeRoom(tx, orgId, userId);
      await tx.workSession.create({
        data: {
          id,
          orgId,
          userId,
          tokenId: writer.tokenId,
          projectId: input.projectId ?? null,
          releaseId: input.releaseId ?? null,
          title: input.title,
          goal: input.goal || null,
          targetUpdate: input.targetUpdate ?? null,
          source: writer.source.slice(0, 100),
          notes: [],
          remaining: addItems([], input.remaining ?? []),
          lastActivityAt: now,
        },
      });
    });
    return this.afterWrite(ctx, id);
  }

  async update(
    ctx: MembershipContext,
    input: UpdateWork,
    writer: WorkWriter,
  ): Promise<WorkSessionDto> {
    await this.authorizer.assertAllowed(ctx, 'task.write');
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const row = await this.lockOwn(tx, ctx, input.sessionId);
      if (row.status === 'ARCHIVED') {
        throw new AppError(
          'conflict',
          'This work is archived. Its owner can bring it back in shipLua.',
        );
      }
      const notes = readNotes(row.notes);
      if (input.note) {
        notes.push({ at: this.clock().toISOString(), text: input.note });
      }
      let remaining = readItems(row.remaining);
      if (input.completed?.length) {
        const done = new Set(input.completed);
        remaining = remaining.map((item) => (done.has(item.id) ? { ...item, done: true } : item));
      }
      if (input.addRemaining?.length) {
        remaining = addItems(remaining, input.addRemaining);
      }
      await tx.workSession.update({
        where: { id: row.id },
        data: {
          notes: notes.slice(-WORK_LOG_LIMITS.notes),
          remaining,
          ...(input.status ? { status: input.status.toUpperCase() as Status } : {}),
          ...(input.title ? { title: input.title } : {}),
          ...(input.targetUpdate ? { targetUpdate: input.targetUpdate } : {}),
          source: writer.source.slice(0, 100),
          lastActivityAt: this.clock(),
        },
      });
    });
    return this.afterWrite(ctx, input.sessionId);
  }

  /** The caller's own sessions, most recent first. Without a status, everything not archived. */
  async list(ctx: MembershipContext, status?: WorkSessionStatusDto): Promise<WorkSessionListDto> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.workSession.findMany({
        where: {
          orgId,
          userId,
          status: status ? (status.toUpperCase() as Status) : { not: 'ARCHIVED' },
          ...optionalGameWhere(ctx),
        },
        orderBy: { lastActivityAt: 'desc' },
        take: 100,
      });
      const setting = await tx.workLogSetting.findUnique({
        where: { orgId_userId: { orgId, userId } },
      });
      return { items: await this.dtos(tx, orgId, rows), autoTasks: setting?.autoTasks ?? false };
    });
  }

  async get(ctx: MembershipContext, sessionId: string): Promise<WorkSessionDto> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const row = await tx.workSession.findFirst({
        where: { id: sessionId, orgId, userId: ctx.membership.userId },
      });
      if (!row) throw new AppError('not_found', NOT_FOUND);
      const [dto] = await this.dtos(tx, orgId, [row]);
      return dto!;
    });
  }

  /** Website: archive, resume, pause or finish. Only the owner. */
  async setStatus(
    ctx: MembershipContext,
    sessionId: string,
    status: WorkSessionStatusDto,
  ): Promise<WorkSessionDto> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    await withTenant(this.db, ctx.org.id, async (tx) => {
      const row = await this.lockOwn(tx, ctx, sessionId);
      await tx.workSession.update({
        where: { id: row.id },
        data: { status: status.toUpperCase() as Status },
      });
    });
    return this.get(ctx, sessionId);
  }

  /** Website: the owner turns what is left into tasks, every open item or the ones picked. */
  async makeTasks(
    ctx: MembershipContext,
    sessionId: string,
    input: MakeWorkTasksRequest,
    request: RequestMeta,
  ): Promise<{ session: WorkSessionDto; created: number }> {
    await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    await this.get(ctx, sessionId);
    const created = await this.createTasks(ctx, sessionId, input.itemIds ?? null, 'click', request);
    return { session: await this.get(ctx, sessionId), created };
  }

  async getSettings(ctx: MembershipContext): Promise<{ autoTasks: boolean }> {
    await this.authorizer.assertAllowed(ctx, 'task.read');
    const orgId = ctx.org.id;
    const setting = await withTenant(this.db, orgId, (tx) =>
      tx.workLogSetting.findUnique({
        where: { orgId_userId: { orgId, userId: ctx.membership.userId } },
      }),
    );
    return { autoTasks: setting?.autoTasks ?? false };
  }

  /** "Always allow" is the person's own choice; turning it on needs a role that can create tasks. */
  async setSettings(
    ctx: MembershipContext,
    input: { autoTasks: boolean },
    request: RequestMeta,
  ): Promise<{ autoTasks: boolean }> {
    await this.authorizer.assertAllowed(
      ctx,
      input.autoTasks ? 'task.write' : 'task.read',
      {},
      request,
    );
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    await withTenant(this.db, orgId, async (tx) => {
      await tx.workLogSetting.upsert({
        where: { orgId_userId: { orgId, userId } },
        create: { orgId, userId, autoTasks: input.autoTasks },
        update: { autoTasks: input.autoTasks },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId },
          action: 'work_log.settings_changed',
          targetType: 'user',
          targetId: userId,
          metadata: { autoTasks: input.autoTasks },
          request,
        },
        tx,
      );
    });
    return { autoTasks: input.autoTasks };
  }

  /** After an agent writes: with "Always allow" on, new open items become tasks right away. */
  private async afterWrite(ctx: MembershipContext, sessionId: string): Promise<WorkSessionDto> {
    const { autoTasks } = await this.getSettings(ctx);
    if (autoTasks) {
      // The log is saved either way; anything not made into a task stays for a click later.
      await this.createTasks(ctx, sessionId, null, 'auto', {}).catch((error: unknown) => {
        if (!(error instanceof AppError)) throw error;
      });
    }
    return this.get(ctx, sessionId);
  }

  private async createTasks(
    ctx: MembershipContext,
    sessionId: string,
    itemIds: string[] | null,
    via: 'click' | 'auto',
    request: RequestMeta,
  ): Promise<number> {
    const orgId = ctx.org.id;
    const session = await withTenant(this.db, orgId, (tx) =>
      tx.workSession.findFirst({ where: { id: sessionId, orgId, userId: ctx.membership.userId } }),
    );
    if (!session || session.status === 'ARCHIVED') return 0;
    const wanted = itemIds ? new Set(itemIds) : null;
    const open = readItems(session.remaining).filter(
      (item) => !item.done && !item.taskId && (!wanted || wanted.has(item.id)),
    );
    if (open.length === 0) return 0;

    const made = new Map<string, { taskId: string; taskNumber: number }>();
    for (const item of open) {
      const task = await this.tasks.createTask(
        ctx,
        {
          title: item.text,
          description: `From the work log "${session.title}", kept by ${session.source}.`,
          ...(session.projectId ? { projectId: session.projectId } : {}),
          ...(session.releaseId ? { releaseId: session.releaseId } : {}),
        },
        request,
      );
      made.set(item.id, { taskId: task.id, taskNumber: task.number });
    }
    await withTenant(this.db, orgId, async (tx) => {
      const row = await this.lockOwn(tx, ctx, sessionId);
      const remaining = readItems(row.remaining).map((item) => {
        const task = made.get(item.id);
        return task && !item.taskId ? { ...item, ...task } : item;
      });
      await tx.workSession.update({ where: { id: row.id }, data: { remaining } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'work_session.tasks_made',
          targetType: 'work_session',
          targetId: row.id,
          metadata: { via, count: made.size },
          request,
        },
        tx,
      );
    });
    return made.size;
  }

  private async lockOwn(
    tx: TransactionClient,
    ctx: MembershipContext,
    sessionId: string,
  ): Promise<WorkSession> {
    await tx.$queryRaw`SELECT id FROM work_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`;
    const row = await tx.workSession.findFirst({
      where: { id: sessionId, orgId: ctx.org.id, userId: ctx.membership.userId },
    });
    if (!row) throw new AppError('not_found', NOT_FOUND);
    return row;
  }

  /** Keeps each person's log bounded: the oldest finished or archived sessions go first. */
  private async makeRoom(tx: TransactionClient, orgId: string, userId: string): Promise<void> {
    const extra = await tx.workSession.findMany({
      where: { orgId, userId },
      orderBy: [{ status: 'asc' }, { lastActivityAt: 'desc' }],
      select: { id: true, status: true },
      skip: WORK_LOG_LIMITS.perUser - 1,
    });
    const old = extra.filter((row) => row.status === 'DONE' || row.status === 'ARCHIVED');
    if (extra.length > old.length) {
      throw new AppError(
        'conflict',
        'Too much open work in the log. Archive or finish some in shipLua first.',
      );
    }
    if (old.length > 0) {
      await tx.workSession.deleteMany({ where: { id: { in: old.map((row) => row.id) } } });
    }
  }

  private async checkLinks(
    tx: TransactionClient,
    orgId: string,
    projectId: string | null,
    releaseId: string | null,
  ): Promise<void> {
    if (projectId) {
      const project = await tx.project.findFirst({
        where: { id: projectId, orgId, deletedAt: null },
        select: { id: true },
      });
      if (!project) {
        throw new AppError('validation_failed', 'That experience is not in this studio.', [
          { path: 'projectId', message: 'Unknown experience' },
        ]);
      }
    }
    if (releaseId) {
      const release = await tx.release.findFirst({
        where: { id: releaseId, orgId },
        select: { id: true },
      });
      if (!release) {
        throw new AppError('validation_failed', 'That release is not in this studio.', [
          { path: 'releaseId', message: 'Unknown release' },
        ]);
      }
    }
  }

  private async dtos(
    tx: TransactionClient,
    orgId: string,
    rows: WorkSession[],
  ): Promise<WorkSessionDto[]> {
    const projectIds = [...new Set(rows.flatMap((row) => (row.projectId ? [row.projectId] : [])))];
    const releaseIds = [...new Set(rows.flatMap((row) => (row.releaseId ? [row.releaseId] : [])))];
    const [projects, releases] = await Promise.all([
      projectIds.length
        ? tx.project.findMany({
            where: { orgId, id: { in: projectIds }, deletedAt: null },
            select: { id: true, name: true },
          })
        : [],
      releaseIds.length
        ? tx.release.findMany({
            where: { orgId, id: { in: releaseIds } },
            select: { id: true, name: true },
          })
        : [],
    ]);
    const projectNames = new Map(projects.map((p) => [p.id, p.name]));
    const releaseNames = new Map(releases.map((r) => [r.id, r.name]));
    return rows.map((row) => {
      const project = row.projectId ? projectNames.get(row.projectId) : undefined;
      const release = row.releaseId ? releaseNames.get(row.releaseId) : undefined;
      return {
        id: row.id,
        title: row.title,
        goal: row.goal,
        targetUpdate: row.targetUpdate,
        status: row.status.toLowerCase() as WorkSessionStatusDto,
        project: project !== undefined ? { id: row.projectId!, name: project } : null,
        release: release !== undefined ? { id: row.releaseId!, name: release } : null,
        source: row.source,
        notes: readNotes(row.notes),
        remaining: readItems(row.remaining),
        lastActivityAt: row.lastActivityAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
      };
    });
  }
}

function readNotes(value: unknown): WorkNoteDto[] {
  return Array.isArray(value) ? (value as WorkNoteDto[]) : [];
}

function readItems(value: unknown): WorkItemDto[] {
  return Array.isArray(value) ? (value as WorkItemDto[]) : [];
}

/**
 * Adds items with the next short ids, skipping text already open. When the list is full, the
 * oldest finished items make room; open ones are never dropped.
 */
export function addItems(items: WorkItemDto[], texts: string[]): WorkItemDto[] {
  const next = [...items];
  let lastId = next.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0);
  for (const text of texts) {
    const key = text.toLowerCase();
    if (next.some((item) => !item.done && item.text.toLowerCase() === key)) continue;
    if (next.length >= WORK_LOG_LIMITS.remaining) {
      const finished = next.findIndex((item) => item.done);
      if (finished === -1) {
        throw new AppError(
          'validation_failed',
          `A work session holds up to ${WORK_LOG_LIMITS.remaining} items. Mark some done first.`,
        );
      }
      next.splice(finished, 1);
    }
    lastId += 1;
    next.push({ id: String(lastId), text, done: false, taskId: null, taskNumber: null });
  }
  return next;
}
