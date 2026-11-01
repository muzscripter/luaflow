import {
  CreateGameGoalRequestSchema,
  GameGoalParamsSchema,
  ProjectParamsSchema,
  type CreateGameGoalRequest,
  type GameGoalDto,
  type GameGoalListDto,
} from '@luaflow/contracts';
import type { GameGoalsService } from '@luaflow/health';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { Auth } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { GAME_GOALS, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const goalParams = new ZodValidationPipe(GameGoalParamsSchema);
type GoalParams = { orgId: string; projectId: string; goalId: string };

/** Goals a studio sets for one game; the page labels them from the game's own numbers. */
@Controller('orgs/:orgId/projects/:projectId/goals')
export class GameGoalsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(GAME_GOALS) private readonly goals: GameGoalsService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<GameGoalListDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.goals.list(ctx, params.projectId) };
  }

  @Post()
  async create(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(CreateGameGoalRequestSchema)) body: CreateGameGoalRequest,
  ): Promise<GameGoalDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.goals.create(ctx, params.projectId, body);
  }

  @Delete(':goalId')
  @HttpCode(204)
  async remove(@Auth() auth: RequestAuth, @Param(goalParams) params: GoalParams): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.goals.remove(ctx, params.projectId, params.goalId);
  }
}
