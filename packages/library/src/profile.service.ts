import {
  AppError,
  type ContributionKind,
  type ContributionsDto,
  type MembershipProfileDto,
  type StudioMilestonesDto,
  type UpdateMembershipProfileRequest,
  type UpdateProfileRequest,
} from '@luaflow/contracts';
import { Prisma, withTenant, type DatabaseClient, type User } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { ccuMilestones, dayKey, emptyByKind, fillDays, streaks } from './contributions.js';
import type { LibraryAuthorizer } from './library.service.js';

const DAY_MS = 86_400_000;

const USERNAME_TAKEN = 'That username is taken. Try another one.';

/** The member's own name, username, and title in a studio. Nobody can edit someone else's. */
export class ProfileService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: LibraryAuthorizer,
  ) {}

  async updateProfile(userId: string, input: UpdateProfileRequest): Promise<User> {
    try {
      return await this.db.user.update({
        where: { id: userId },
        data: {
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(input.username !== undefined ? { username: input.username } : {}),
          ...(input.jobRole !== undefined ? { jobRole: input.jobRole } : {}),
          ...(input.startWith !== undefined ? { startWith: input.startWith } : {}),
          ...(input.productNews !== undefined ? { productNews: input.productNews } : {}),
          ...(input.onboarded ? { onboardedAt: new Date() } : {}),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError('conflict', USERNAME_TAKEN, [
          { path: 'username', message: USERNAME_TAKEN },
        ]);
      }
      throw error;
    }
  }

  async membershipProfile(ctx: MembershipContext): Promise<MembershipProfileDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const row = await this.db.membership.findUnique({
      where: { id: ctx.membership.id },
      select: { title: true },
    });
    return { title: row?.title ?? null };
  }

  async updateMembershipProfile(
    ctx: MembershipContext,
    input: UpdateMembershipProfileRequest,
  ): Promise<MembershipProfileDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const row = await this.db.membership.update({
      where: { id: ctx.membership.id },
      data: { title: input.title },
      select: { title: true },
    });
    return { title: row.title };
  }

  /**
   * A member's contributions in this studio over the last year, counted from the records they
   * made: tasks, comments, updates, LiveOps events, docs and messages to the agent. Any member
   * can see a teammate's; someone outside the studio gets 404.
   */
  async contributions(ctx: MembershipContext, userId: string): Promise<ContributionsDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    const member = await this.db.membership.findFirst({
      where: { orgId, userId },
      select: { title: true, user: { select: { id: true, displayName: true, username: true } } },
    });
    if (!member) throw new AppError('not_found', 'That person is not in this studio.');
    const to = new Date();
    const from = new Date(Date.parse(dayKey(to)) - 364 * DAY_MS);
    const rows = await withTenant(
      this.db,
      orgId,
      (tx) =>
        tx.$queryRaw<{ kind: ContributionKind; day: string; count: number }[]>`
        SELECT kind, to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*)::int AS count
        FROM (
          SELECT 'task_created' AS kind, created_at AS at FROM tasks
            WHERE org_id = ${orgId}::uuid AND created_by_id = ${userId}::uuid
          UNION ALL
          SELECT 'task_completed', completed_at FROM tasks
            WHERE org_id = ${orgId}::uuid AND completed_at IS NOT NULL
              AND coalesce(assignee_id, created_by_id) = ${userId}::uuid
          UNION ALL
          SELECT 'comment', created_at FROM task_comments
            WHERE org_id = ${orgId}::uuid AND author_id = ${userId}::uuid
          UNION ALL
          SELECT 'release_created', created_at FROM releases
            WHERE org_id = ${orgId}::uuid AND created_by_id = ${userId}::uuid
          UNION ALL
          SELECT 'release_shipped', released_at FROM releases
            WHERE org_id = ${orgId}::uuid AND released_at IS NOT NULL
              AND created_by_id = ${userId}::uuid
          UNION ALL
          SELECT 'event_planned', created_at FROM liveops_events
            WHERE org_id = ${orgId}::uuid AND created_by_id = ${userId}::uuid
          UNION ALL
          SELECT 'doc_written', created_at FROM docs
            WHERE org_id = ${orgId}::uuid AND created_by_id = ${userId}::uuid
          UNION ALL
          SELECT 'agent_message', m.created_at FROM conversation_messages m
            JOIN conversations c ON c.org_id = m.org_id AND c.id = m.conversation_id
            WHERE m.org_id = ${orgId}::uuid AND c.user_id = ${userId}::uuid AND m.role = 'USER'
        ) AS activity
        WHERE at >= ${from}
        GROUP BY 1, 2`,
    );
    const byKind = emptyByKind();
    for (const row of rows) byKind[row.kind] += row.count;
    const days = fillDays(rows, from, to);
    const { current, longest } = streaks(days);
    const busiest = days.reduce<(typeof days)[number] | null>(
      (best, day) => (day.count > 0 && (!best || day.count > best.count) ? day : best),
      null,
    );
    return {
      user: { ...member.user, title: member.title },
      from: dayKey(from),
      to: dayKey(to),
      days,
      total: days.reduce((sum, day) => sum + day.count, 0),
      byKind,
      currentStreak: current,
      longestStreak: longest,
      busiestDay: busiest,
    };
  }

  /**
   * Peak players per day for the studio's games over the last year, from Market's own readings
   * (the highest we saw, not Roblox's all-time record), and when each milestone was first hit.
   */
  async milestones(ctx: MembershipContext): Promise<StudioMilestonesDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    const projects = await withTenant(this.db, orgId, (tx) =>
      tx.project.findMany({
        where: { orgId, deletedAt: null },
        select: { id: true, name: true, robloxUniverseId: true },
        orderBy: { createdAt: 'asc' },
        take: 50,
      }),
    );
    const universeIds = projects
      .map((project) => project.robloxUniverseId?.toString())
      .filter((id): id is string => Boolean(id));
    const since = new Date(Date.now() - 365 * DAY_MS);
    const daily = universeIds.length
      ? await this.db.marketDaily.findMany({
          where: { universeId: { in: universeIds }, day: { gte: since } },
          select: { universeId: true, day: true, peak: true },
          orderBy: { day: 'asc' },
        })
      : [];
    return {
      games: projects.map((project) => {
        const universeId = project.robloxUniverseId?.toString() ?? null;
        const history = daily
          .filter((row) => row.universeId === universeId)
          .map((row) => ({ day: dayKey(row.day), peak: row.peak }));
        const top = history.reduce<(typeof history)[number] | null>(
          (best, point) => (!best || point.peak > best.peak ? point : best),
          null,
        );
        return {
          projectId: project.id,
          name: project.name,
          universeId,
          tracked: history.length > 0,
          highestPeak: top?.peak ?? null,
          highestPeakDay: top?.day ?? null,
          history,
          milestones: ccuMilestones(history),
        };
      }),
    };
  }
}
