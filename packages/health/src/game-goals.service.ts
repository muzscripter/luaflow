import {
  AppError,
  GAME_GOAL_LIMIT,
  InsightMetricIdSchema,
  type CreateGameGoalRequest,
  type GameGoalDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { assertGame, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import type { HealthAuthorizer } from './health.service.js';

const NOT_FOUND = 'That goal was not found.';
const FORMER_MEMBER = 'Former member';

type Row = Awaited<ReturnType<TransactionClient['gameGoal']['findFirstOrThrow']>>;

/** Goals a studio sets for one game. Members who can read analytics see them; savers set them. */
export class GameGoalsService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: HealthAuthorizer,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async list(ctx: MembershipContext, projectId: string): Promise<GameGoalDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    assertGame(ctx, projectId);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      const rows = await tx.gameGoal.findMany({
        where: { orgId, projectId },
        orderBy: { deadline: 'asc' },
        take: GAME_GOAL_LIMIT,
      });
      return toDtos(tx, rows);
    });
  }

  async create(
    ctx: MembershipContext,
    projectId: string,
    input: CreateGameGoalRequest,
  ): Promise<GameGoalDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    assertGame(ctx, projectId);
    const today = this.clock().toISOString().slice(0, 10);
    if (input.deadline <= today) {
      throw new AppError('validation_failed', 'Pick a date in the future for the goal.');
    }
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
      const count = await tx.gameGoal.count({ where: { orgId, projectId } });
      if (count >= GAME_GOAL_LIMIT) {
        throw new AppError(
          'conflict',
          `This game already has ${GAME_GOAL_LIMIT} goals. Remove one first.`,
        );
      }
      const row = await tx.gameGoal.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          metric: input.metric,
          target: input.target,
          deadline: new Date(`${input.deadline}T00:00:00Z`),
          createdById: ctx.membership.userId,
        },
      });
      const [dto] = await toDtos(tx, [row]);
      return dto as GameGoalDto;
    });
  }

  async remove(ctx: MembershipContext, projectId: string, goalId: string): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    assertGame(ctx, projectId);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const deleted = await tx.gameGoal.deleteMany({ where: { orgId, projectId, id: goalId } });
      if (deleted.count === 0) throw new AppError('not_found', NOT_FOUND);
    });
  }
}

async function toDtos(tx: TransactionClient, rows: Row[]): Promise<GameGoalDto[]> {
  const users = await tx.user.findMany({
    where: { id: { in: [...new Set(rows.map((row) => row.createdById))] } },
    select: { id: true, displayName: true },
  });
  const names = new Map(users.map((user) => [user.id, user.displayName]));
  return rows.flatMap((row) => {
    // A metric renamed or dropped since the goal was set is left out rather than shown wrong.
    const metric = InsightMetricIdSchema.safeParse(row.metric);
    if (!metric.success) return [];
    return [
      {
        id: row.id,
        metric: metric.data,
        target: row.target,
        deadline: row.deadline.toISOString().slice(0, 10),
        createdBy: {
          id: row.createdById,
          displayName: names.get(row.createdById) ?? FORMER_MEMBER,
        },
        createdAt: row.createdAt.toISOString(),
      },
    ];
  });
}

async function assertProject(tx: TransactionClient, orgId: string, projectId: string) {
  const project = await tx.project.findFirst({
    where: { orgId, id: projectId, deletedAt: null },
    select: { id: true },
  });
  if (!project) throw new AppError('not_found', 'Experience not found.');
}
