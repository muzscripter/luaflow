import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type GameAccessDto,
  type OrgRoleDto,
  type UpdateGameAccess,
  type UpdateGameTeam,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { roleCan } from '@luaflow/policy';
import { assertGame } from './game-access.js';
import type { MembershipContext, OrgsService } from './orgs.service.js';

const UNLIMITED: ReadonlySet<string> = new Set(['OWNER', 'ADMIN']);
const MEMBER_NOT_FOUND = 'Member not found.';

export interface GameTeamMemberDto {
  userId: string;
  displayName: string;
  role: OrgRoleDto;
  /** "all": sees every game (owner, admin or not limited); "team": on this game's team. */
  access: 'all' | 'team';
}

/**
 * Game teams: an owner or admin limits a member to chosen games. Enforcement reads the same
 * tables through loadGameScope, so what this service writes is what the API enforces.
 */
export class GameTeamsService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: Pick<OrgsService, 'assertAllowed'>,
  ) {}

  /** Everyone's access for owners and admins; just your own for anyone else. */
  async list(ctx: MembershipContext): Promise<GameAccessDto[]> {
    await this.authorizer.assertAllowed(ctx, 'member.list');
    const everyone = roleCan(ctx.membership.role, 'member.games');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const userFilter = everyone ? {} : { userId: ctx.membership.userId };
      const [members, limits, teams] = await Promise.all([
        tx.membership.findMany({
          where: { orgId, ...userFilter },
          select: { userId: true, role: true },
        }),
        tx.gameAccessLimit.findMany({ where: { orgId, ...userFilter }, select: { userId: true } }),
        tx.projectMember.findMany({
          where: { orgId, ...userFilter, project: { deletedAt: null } },
          select: { userId: true, projectId: true },
        }),
      ]);
      const limited = new Set(limits.map((row) => row.userId));
      return members.map((member) => ({
        userId: member.userId,
        limited: limited.has(member.userId) && !UNLIMITED.has(member.role),
        projectIds: teams.filter((row) => row.userId === member.userId).map((row) => row.projectId),
      }));
    });
  }

  async set(
    ctx: MembershipContext,
    userId: string,
    input: UpdateGameAccess,
    request: RequestMeta,
  ): Promise<GameAccessDto> {
    await this.authorizer.assertAllowed(ctx, 'member.games', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const target = await this.target(tx, orgId, userId);
      if (input.limited && UNLIMITED.has(target.role)) {
        throw new AppError(
          'conflict',
          'Owners and admins always see every game. Change their role first.',
        );
      }
      const projectIds = [...new Set(input.projectIds)];
      await this.assertGames(tx, orgId, projectIds);
      if (input.limited) {
        await tx.gameAccessLimit.upsert({
          where: { orgId_userId: { orgId, userId } },
          create: { orgId, userId },
          update: {},
        });
      } else {
        await tx.gameAccessLimit.deleteMany({ where: { orgId, userId } });
      }
      await tx.projectMember.deleteMany({
        where: { orgId, userId, projectId: { notIn: projectIds } },
      });
      await tx.projectMember.createMany({
        data: projectIds.map((projectId) => ({
          orgId,
          projectId,
          userId,
          addedById: ctx.membership.userId,
        })),
        skipDuplicates: true,
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'org.member.games_changed',
          targetType: 'user',
          targetId: userId,
          metadata: { limited: input.limited, games: projectIds.length },
          request,
        },
        tx,
      );
      return { userId, limited: input.limited, projectIds };
    });
  }

  /** Who can open one game, for the game's People section. */
  async team(ctx: MembershipContext, projectId: string): Promise<GameTeamMemberDto[]> {
    await this.authorizer.assertAllowed(ctx, 'member.list');
    assertGame(ctx, projectId);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.assertGames(tx, orgId, [projectId]);
      const [members, limits, team] = await Promise.all([
        tx.membership.findMany({
          where: { orgId },
          select: { userId: true, role: true, user: { select: { displayName: true } } },
          orderBy: { createdAt: 'asc' },
        }),
        tx.gameAccessLimit.findMany({ where: { orgId }, select: { userId: true } }),
        tx.projectMember.findMany({ where: { orgId, projectId }, select: { userId: true } }),
      ]);
      const limited = new Set(limits.map((row) => row.userId));
      const onTeam = new Set(team.map((row) => row.userId));
      return members.flatMap((member): GameTeamMemberDto[] => {
        const all = UNLIMITED.has(member.role) || !limited.has(member.userId);
        if (!all && !onTeam.has(member.userId)) return [];
        return [
          {
            userId: member.userId,
            displayName: member.user.displayName,
            role: member.role,
            access: all ? 'all' : 'team',
          },
        ];
      });
    });
  }

  /** Adds a member to one game's team or takes them off it. */
  async setTeam(
    ctx: MembershipContext,
    projectId: string,
    input: UpdateGameTeam,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'member.games', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      await this.target(tx, orgId, input.userId);
      await this.assertGames(tx, orgId, [projectId]);
      if (input.onTeam) {
        await tx.projectMember.createMany({
          data: [{ orgId, projectId, userId: input.userId, addedById: ctx.membership.userId }],
          skipDuplicates: true,
        });
      } else {
        await tx.projectMember.deleteMany({ where: { orgId, projectId, userId: input.userId } });
      }
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'org.member.games_changed',
          targetType: 'user',
          targetId: input.userId,
          metadata: { projectId, onTeam: input.onTeam },
          request,
        },
        tx,
      );
    });
  }

  private async target(tx: TransactionClient, orgId: string, userId: string) {
    const member = await tx.membership.findUnique({
      where: { orgId_userId: { orgId, userId } },
      select: { userId: true, role: true },
    });
    if (!member) throw new AppError('not_found', MEMBER_NOT_FOUND);
    return member;
  }

  private async assertGames(tx: TransactionClient, orgId: string, projectIds: string[]) {
    if (projectIds.length === 0) return;
    const found = await tx.project.count({
      where: { orgId, id: { in: projectIds }, deletedAt: null },
    });
    if (found !== projectIds.length) throw new AppError('not_found', 'Experience not found.');
  }
}
