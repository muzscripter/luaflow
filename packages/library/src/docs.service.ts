import {
  AppError,
  type CreateDocRequest,
  type DocDto,
  type DocSummaryDto,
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
const LIST_LIMIT = 200;
const EXCERPT_LENGTH = 160;

/** The first words of a doc, without heading marks, for lists and search. */
export function excerpt(body: string): string {
  const text = body
    .replace(/^#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH - 1)}…` : text;
}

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
        },
        orderBy: { updatedAt: 'desc' },
        take: LIST_LIMIT,
      });
      const describe = await this.describer(tx, rows);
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

  async create(ctx: MembershipContext, input: CreateDocRequest): Promise<DocDto> {
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const projectId = input.projectId ?? null;
      if (projectId) await this.assertProject(tx, orgId, projectId);
      const row = await tx.doc.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          kind: input.kind,
          title: input.title,
          body: input.body ?? '',
          createdById: ctx.membership.userId,
          updatedById: ctx.membership.userId,
        },
      });
      return this.full(tx, ctx, row);
    });
  }

  async update(ctx: MembershipContext, docId: string, input: UpdateDocRequest): Promise<DocDto> {
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, ctx, docId);
      if (input.projectId) await this.assertProject(tx, orgId, input.projectId);
      const row = await tx.doc.update({
        where: { id: existing.id },
        data: {
          ...(input.kind !== undefined ? { kind: input.kind } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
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

  private async assertProject(tx: TransactionClient, orgId: string, projectId: string) {
    const project = await tx.project.findFirst({
      where: { orgId, id: projectId, deletedAt: null },
      select: { id: true },
    });
    if (!project) {
      throw new AppError('not_found', PROJECT_NOT_FOUND, [
        { path: 'projectId', message: PROJECT_NOT_FOUND },
      ]);
    }
  }

  private async full(tx: TransactionClient, ctx: MembershipContext, row: Doc): Promise<DocDto> {
    const describe = await this.describer(tx, [row]);
    return {
      ...describe(row),
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      canEdit: roleCan(ctx.membership.role, 'project.notes'),
    };
  }

  /** Loads the experience and member names the rows refer to, once. */
  private async describer(tx: TransactionClient, rows: Doc[]) {
    const projectIds = [...new Set(rows.flatMap((row) => (row.projectId ? [row.projectId] : [])))];
    const userIds = [...new Set(rows.map((row) => row.updatedById))];
    const [projects, users] = await Promise.all([
      projectIds.length
        ? tx.project.findMany({
            where: { id: { in: projectIds } },
            select: { id: true, name: true },
          })
        : [],
      userIds.length
        ? tx.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, displayName: true },
          })
        : [],
    ]);
    const projectNames = new Map(projects.map((project) => [project.id, project.name]));
    const userNames = new Map(users.map((user) => [user.id, user.displayName]));
    return (row: Doc): DocSummaryDto => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      project: row.projectId
        ? { id: row.projectId, name: projectNames.get(row.projectId) ?? 'Experience' }
        : null,
      excerpt: excerpt(row.body),
      updatedBy: userNames.get(row.updatedById) ?? null,
      updatedAt: row.updatedAt.toISOString(),
    });
  }
}
