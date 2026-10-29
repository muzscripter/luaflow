import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type CreateProjectRequest,
  type ProjectDto,
  type SeverityCounts,
  type UpdateProjectRequest,
} from '@luaflow/contracts';
import {
  Prisma,
  isUniqueViolation,
  withTenant,
  type DatabaseClient,
  type Project,
  type TransactionClient,
} from '@luaflow/db';
import { projectWhere, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import type { Authorizer } from './authorizer.js';
import { emptySeverityCounts, toProjectDto } from './mappers.js';

/** Room for another game on the studio owner's account and plan (billing AccountLimits). */
export interface GameAllowance {
  planName: string;
  limit: number | null;
  used: number;
  canAdd: boolean;
}

export interface ProjectsServiceOptions {
  /** A hard per-studio cap, apart from plan limits; null or absent means none. */
  maxProjectsPerOrg?: number | null;
  /** The account's plan limit on games; absent means no plan limit (tests, the worker). */
  gameAllowance?: (orgId: string) => Promise<GameAllowance>;
}

const NOT_FOUND = 'Project not found.';
const ACTIVE_FINDING_STATUSES = ['OPEN', 'ACKNOWLEDGED'] as const;

export class ProjectsService {
  private readonly maxProjects: number | null;
  private readonly allowance: ((orgId: string) => Promise<GameAllowance>) | null;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: Authorizer,
    options: ProjectsServiceOptions = {},
  ) {
    this.maxProjects = options.maxProjectsPerOrg ?? null;
    this.allowance = options.gameAllowance ?? null;
  }

  /** Whether the studio's account may add another game; read-only, for setup guides. */
  async gameAllowance(ctx: MembershipContext): Promise<GameAllowance> {
    if (this.allowance) return this.allowance(ctx.org.id);
    const orgId = ctx.org.id;
    const used = await withTenant(this.db, orgId, (tx) =>
      tx.project.count({ where: { orgId, deletedAt: null } }),
    );
    return { planName: '', limit: null, used, canAdd: true };
  }

  /**
   * `discovery` is passed by the server for Studio and AI-tool finds. Otherwise a universe one of
   * the studio's Roblox connections grants counts as found from that connection.
   */
  async create(
    ctx: MembershipContext,
    input: CreateProjectRequest,
    request: RequestMeta,
    discovery?: { via: 'STUDIO' | 'MCP'; label: string | null },
  ): Promise<ProjectDto> {
    await this.authorizer.assertAllowed(ctx, 'project.create', {}, request);
    const orgId = ctx.org.id;
    const allowance = this.allowance ? await this.allowance(orgId) : null;
    if (allowance && !allowance.canAdd) {
      throw new AppError(
        'plan_limit_reached',
        `Upgrade to add more games. Your ${allowance.planName} plan includes ${allowance.limit ?? 0} ${allowance.limit === 1 ? 'game' : 'games'}.`,
      );
    }
    try {
      return await withTenant(this.db, orgId, async (tx) => {
        if (this.allowance) {
          await tx.$queryRaw(Prisma.sql`SELECT id FROM users WHERE id = (
            SELECT user_id FROM memberships WHERE org_id = ${orgId}::uuid AND role = 'OWNER' ORDER BY created_at ASC LIMIT 1
          ) FOR UPDATE`);
          const current = await this.allowance(orgId);
          if (!current.canAdd)
            throw new AppError(
              'plan_limit_reached',
              `Upgrade to add more games. Your ${current.planName} plan includes ${current.limit ?? 0}.`,
            );
        }
        const count = await tx.project.count({ where: { orgId, deletedAt: null } });
        if (this.maxProjects !== null && count >= this.maxProjects) {
          throw new AppError(
            'plan_limit_reached',
            `Your plan allows up to ${this.maxProjects} games.`,
          );
        }
        const universeId = input.robloxUniverseId ? BigInt(input.robloxUniverseId) : null;
        const found = discovery ?? (await connectionFind(tx, orgId, universeId));
        const project = await tx.project.create({
          data: {
            id: uuidv7(),
            orgId,
            name: input.name,
            robloxUniverseId: universeId,
            createdById: ctx.membership.userId,
            ...(found
              ? {
                  discoveredVia: found.via,
                  discoveredLabel: found.label?.slice(0, 100) ?? null,
                  discoveredAt: new Date(),
                }
              : {}),
          },
        });
        await this.audit.record(
          {
            orgId,
            actor: { type: 'USER', userId: ctx.membership.userId },
            action: 'project.created',
            targetType: 'project',
            targetId: project.id,
            request,
          },
          tx,
        );
        return toProjectDto(project, emptySeverityCounts(), null);
      });
    } catch (error) {
      if (
        isUniqueViolation(error, 'roblox_universe_id') ||
        isUniqueViolation(error, 'robloxUniverseId')
      ) {
        throw new AppError('conflict', 'This experience is already in your workspace.', [
          { path: 'robloxUniverseId', message: 'Already added' },
        ]);
      }
      throw error;
    }
  }

  async list(ctx: MembershipContext): Promise<ProjectDto[]> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      const projects = await tx.project.findMany({
        where: { orgId: ctx.org.id, deletedAt: null, ...projectWhere(ctx) },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 200,
      });
      return Promise.all(projects.map((project) => this.describe(tx, project)));
    });
  }

  /** The live experience with this Roblox universe in a studio, if any. No permission check. */
  findByUniverse(orgId: string, universeId: string): Promise<{ id: string; name: string } | null> {
    return withTenant(this.db, orgId, (tx) =>
      tx.project.findFirst({
        where: { orgId, robloxUniverseId: BigInt(universeId), deletedAt: null },
        select: { id: true, name: true },
      }),
    );
  }

  async get(ctx: MembershipContext, projectId: string): Promise<ProjectDto> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      const project = await this.find(tx, ctx.org.id, projectId);
      return this.describe(tx, project);
    });
  }

  async update(
    ctx: MembershipContext,
    projectId: string,
    input: UpdateProjectRequest,
    request: RequestMeta,
  ): Promise<ProjectDto> {
    await this.authorizer.assertAllowed(
      ctx,
      input.status === 'ARCHIVED'
        ? 'project.archive'
        : Object.keys(input).every((key) => key === 'notes')
          ? 'project.notes'
          : 'project.create',
      {},
      request,
    );
    try {
      return await withTenant(this.db, ctx.org.id, async (tx) => {
        const existing = await this.find(tx, ctx.org.id, projectId);
        const project = await tx.project.update({
          where: { id: existing.id },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
            ...(input.robloxUniverseId !== undefined
              ? {
                  robloxUniverseId:
                    input.robloxUniverseId === null ? null : BigInt(input.robloxUniverseId),
                }
              : {}),
          },
        });
        await this.audit.record(
          {
            orgId: ctx.org.id,
            actor: { type: 'USER', userId: ctx.membership.userId },
            action: 'project.updated',
            targetType: 'project',
            targetId: project.id,
            metadata: { fields: Object.keys(input).join(',') },
            request,
          },
          tx,
        );
        return this.describe(tx, project);
      });
    } catch (error) {
      if (
        isUniqueViolation(error, 'roblox_universe_id') ||
        isUniqueViolation(error, 'robloxUniverseId')
      ) {
        throw new AppError('conflict', 'This experience is already in your workspace.');
      }
      throw error;
    }
  }

  /** Loads a live project of this org inside a tenant transaction, or throws not_found. */
  async find(tx: TransactionClient, orgId: string, projectId: string): Promise<Project> {
    const project = await tx.project.findFirst({
      where: { id: projectId, orgId, deletedAt: null },
    });
    if (!project) {
      throw new AppError('not_found', NOT_FOUND);
    }
    return project;
  }

  private async describe(tx: TransactionClient, project: Project): Promise<ProjectDto> {
    const [groups, lastAudit] = await Promise.all([
      tx.finding.groupBy({
        by: ['severity'],
        where: { projectId: project.id, status: { in: [...ACTIVE_FINDING_STATUSES] } },
        _count: { _all: true },
      }),
      tx.auditRun.findFirst({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } }),
    ]);
    const counts: SeverityCounts = emptySeverityCounts();
    for (const group of groups) {
      counts[group.severity] = group._count._all;
    }
    return toProjectDto(project, counts, lastAudit);
  }
}

/** The studio's live Roblox connection that grants this universe, if any. */
async function connectionFind(
  tx: TransactionClient,
  orgId: string,
  universeId: bigint | null,
): Promise<{ via: 'CONNECTION'; label: string | null } | null> {
  if (universeId === null) return null;
  const scope = await tx.connectionScope.findFirst({
    where: {
      orgId,
      robloxUniverseId: universeId,
      connection: { status: { in: ['ACTIVE', 'DEGRADED'] }, revokedAt: null },
    },
    select: { connection: { select: { robloxOwnerName: true, label: true } } },
  });
  if (!scope) return null;
  const owner = scope.connection.robloxOwnerName;
  return { via: 'CONNECTION', label: owner ? `@${owner}` : scope.connection.label };
}
