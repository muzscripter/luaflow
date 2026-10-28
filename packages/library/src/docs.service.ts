import {
  AppError,
  type CreateDocRequest,
  type DocDto,
  type DocSummaryDto,
  docExcerpt as excerpt,
  type ListDocsQuery,
  type UpdateDocRequest,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type Doc, type TransactionClient } from '@luaflow/db';
import { optionalGameWhere, type MembershipContext } from '@luaflow/orgs';
import { roleCan } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import type { LibraryAuthorizer } from './library.service.js';

const DOC_NOT_FOUND = 'That doc was not found.';
const PROJECT_NOT_FOUND = 'That experience was not found.';
const RELEASE_NOT_FOUND = 'That update was not found.';
const EVENT_NOT_FOUND = 'That LiveOps event was not found.';
const TASKS_SHOWN = 50;

/** Where an AI-written doc came from. The run and conversation are the member's own. */
export interface DocOrigin {
  agentRunId: string;
  conversationId: string | null;
}

/** The links a doc may carry, checked against the studio before they are saved. */
interface DocLinks {
  projectId?: string | null | undefined;
  releaseId?: string | null | undefined;
  eventId?: string | null | undefined;
}
const LIST_LIMIT = 200;

/**
 * Studio docs: game design documents, case studies, postmortems and notes. Everyone who can see
 * experiences can read them; members who can edit experience notes can write them. The
 * assistant reads them as data, never as instructions.
 */
export class DocsService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: LibraryAuthorizer,
  ) {}

  async list(ctx: MembershipContext, query: ListDocsQuery): Promise<DocSummaryDto[]> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.doc.findMany({
        where: {
          orgId,
          archivedAt: null,
          ...optionalGameWhere(ctx),
          ...(query.projectId ? { projectId: query.projectId } : {}),
          ...(query.kind ? { kind: query.kind } : {}),
          ...(query.releaseId ? { releaseId: query.releaseId } : {}),
          ...(query.eventId ? { eventId: query.eventId } : {}),
          ...(query.conversationId ? { conversationId: query.conversationId } : {}),
        },
        orderBy: { updatedAt: 'desc' },
        take: LIST_LIMIT,
      });
      const describe = await this.describer(tx, rows, ctx.membership.userId);
      return rows.map((row) => describe(row));
    });
  }

  async get(ctx: MembershipContext, docId: string): Promise<DocDto> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      const row = await this.find(tx, ctx, docId);
      return this.full(tx, ctx, row);
    });
  }

  async create(
    ctx: MembershipContext,
    input: CreateDocRequest,
    origin: DocOrigin | null = null,
  ): Promise<DocDto> {
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, (tx) => this.createIn(tx, ctx, input, origin));
  }

  /**
   * Saves a doc inside a caller's transaction, for plans that make docs and tasks together. The
   * caller has already checked the member may write docs.
   */
  async createIn(
    tx: TransactionClient,
    ctx: MembershipContext,
    input: CreateDocRequest,
    origin: DocOrigin | null = null,
  ): Promise<DocDto> {
    const orgId = ctx.org.id;
    await this.assertLinks(tx, orgId, input);
    const row = await tx.doc.create({
      data: {
        id: uuidv7(),
        orgId,
        projectId: input.projectId ?? null,
        releaseId: input.releaseId ?? null,
        eventId: input.eventId ?? null,
        agentRunId: origin?.agentRunId ?? null,
        conversationId: origin?.conversationId ?? null,
        kind: input.kind,
        title: input.title,
        body: input.body ?? '',
        createdById: ctx.membership.userId,
        updatedById: ctx.membership.userId,
      },
    });
    return this.full(tx, ctx, row);
  }

  /** Docs an AI run wrote, for the answer that wrote them. */
  async listForRuns(
    ctx: MembershipContext,
    runIds: string[],
  ): Promise<Map<string, DocSummaryDto[]>> {
    const result = new Map<string, DocSummaryDto[]>();
    if (runIds.length === 0) return result;
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.doc.findMany({
        where: { orgId, agentRunId: { in: runIds }, archivedAt: null, ...optionalGameWhere(ctx) },
        orderBy: { createdAt: 'asc' },
      });
      const describe = await this.describer(tx, rows, ctx.membership.userId);
      for (const row of rows) {
        const list = result.get(row.agentRunId!) ?? [];
        list.push(describe(row));
        result.set(row.agentRunId!, list);
      }
      return result;
    });
  }

  async update(ctx: MembershipContext, docId: string, input: UpdateDocRequest): Promise<DocDto> {
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, ctx, docId);
      await this.assertLinks(tx, orgId, input);
      const row = await tx.doc.update({
        where: { id: existing.id },
        data: {
          ...(input.kind !== undefined ? { kind: input.kind } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
          ...(input.releaseId !== undefined ? { releaseId: input.releaseId } : {}),
          ...(input.eventId !== undefined ? { eventId: input.eventId } : {}),
          updatedById: ctx.membership.userId,
        },
      });
      return this.full(tx, ctx, row);
    });
  }

  /** Archives the doc. It leaves lists, search and the assistant's reach. */
  async archive(ctx: MembershipContext, docId: string): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, ctx, docId);
      await tx.doc.update({ where: { id: existing.id }, data: { archivedAt: new Date() } });
    });
  }

  private async find(tx: TransactionClient, ctx: MembershipContext, docId: string): Promise<Doc> {
    const row = await tx.doc.findFirst({
      where: { orgId: ctx.org.id, id: docId, archivedAt: null, ...optionalGameWhere(ctx) },
    });
    if (!row) throw new AppError('not_found', DOC_NOT_FOUND);
    return row;
  }

  private async assertLinks(tx: TransactionClient, orgId: string, links: DocLinks) {
    const fail = (path: string, message: string) => {
      throw new AppError('not_found', message, [{ path, message }]);
    };
    if (links.projectId) {
      const project = await tx.project.findFirst({
        where: { orgId, id: links.projectId, deletedAt: null },
        select: { id: true },
      });
      if (!project) fail('projectId', PROJECT_NOT_FOUND);
    }
    if (links.releaseId) {
      const release = await tx.release.findFirst({
        where: { orgId, id: links.releaseId },
        select: { id: true },
      });
      if (!release) fail('releaseId', RELEASE_NOT_FOUND);
    }
    if (links.eventId) {
      const event = await tx.liveOpsEvent.findFirst({
        where: { orgId, id: links.eventId },
        select: { id: true },
      });
      if (!event) fail('eventId', EVENT_NOT_FOUND);
    }
  }

  private async full(tx: TransactionClient, ctx: MembershipContext, row: Doc): Promise<DocDto> {
    const [describe, tasks] = await Promise.all([
      this.describer(tx, [row], ctx.membership.userId),
      tx.task.findMany({
        where: { orgId: row.orgId, docId: row.id },
        select: { id: true, number: true, title: true, status: true },
        orderBy: { number: 'asc' },
        take: TASKS_SHOWN,
      }),
    ]);
    return {
      ...describe(row),
      body: row.body,
      tasks,
      createdAt: row.createdAt.toISOString(),
      canEdit: roleCan(ctx.membership.role, 'project.notes'),
    };
  }

  /**
   * Loads the names the rows refer to, once. A conversation is named only for the member who owns
   * it (conversations are private); for anyone else the doc just says the AI wrote it.
   */
  private async describer(tx: TransactionClient, rows: Doc[], viewerId?: string) {
    const ids = (pick: (row: Doc) => string | null) => [
      ...new Set(rows.flatMap((row) => (pick(row) ? [pick(row)!] : []))),
    ];
    const projectIds = ids((row) => row.projectId);
    const releaseIds = ids((row) => row.releaseId);
    const eventIds = ids((row) => row.eventId);
    const conversationIds = ids((row) => row.conversationId);
    const userIds = ids((row) => row.updatedById);
    const none = Promise.resolve([] as { id: string; name: string }[]);
    const [projects, releases, events, conversations, users] = await Promise.all([
      projectIds.length
        ? tx.project.findMany({
            where: { id: { in: projectIds } },
            select: { id: true, name: true },
          })
        : none,
      releaseIds.length
        ? tx.release.findMany({
            where: { id: { in: releaseIds } },
            select: { id: true, name: true },
          })
        : none,
      eventIds.length
        ? tx.liveOpsEvent.findMany({
            where: { id: { in: eventIds } },
            select: { id: true, name: true },
          })
        : none,
      conversationIds.length && viewerId
        ? tx.conversation.findMany({
            where: { id: { in: conversationIds }, userId: viewerId },
            select: { id: true, title: true },
          })
        : Promise.resolve([] as { id: string; title: string | null }[]),
      userIds.length
        ? tx.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, displayName: true },
          })
        : Promise.resolve([] as { id: string; displayName: string }[]),
    ]);
    const named = (list: { id: string; name: string }[]) =>
      new Map(list.map((item) => [item.id, item.name]));
    const projectNames = named(projects);
    const releaseNames = named(releases);
    const eventNames = named(events);
    const conversationTitles = new Map(conversations.map((item) => [item.id, item.title]));
    const userNames = new Map(users.map((user) => [user.id, user.displayName]));
    const ref = (id: string | null, names: Map<string, string>, fallback: string) =>
      id ? { id, name: names.get(id) ?? fallback } : null;
    return (row: Doc): DocSummaryDto => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      project: ref(row.projectId, projectNames, 'Experience'),
      release: ref(row.releaseId, releaseNames, 'Update'),
      event: ref(row.eventId, eventNames, 'LiveOps event'),
      conversation:
        row.conversationId && conversationTitles.has(row.conversationId)
          ? { id: row.conversationId, title: conversationTitles.get(row.conversationId) ?? null }
          : null,
      fromAi: row.agentRunId !== null || row.conversationId !== null,
      excerpt: excerpt(row.body),
      updatedBy: userNames.get(row.updatedById) ?? null,
      updatedAt: row.updatedAt.toISOString(),
    });
  }
}
