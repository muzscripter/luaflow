import type { RequestMeta } from '@luaflow/audit-log';
import {
  IdSchema,
  OrgParamsSchema,
  UpdateGameAccessSchema,
  UpdateGameTeamSchema,
  type GameAccessDto,
  type UpdateGameAccess,
  type UpdateGameTeam,
} from '@luaflow/contracts';
import type { GameTeamMemberDto, GameTeamsService, OrgsService } from '@luaflow/orgs';
import { Body, Controller, Get, HttpCode, Inject, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { GAME_TEAMS, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const MemberGamesParams = z.object({ orgId: IdSchema, userId: IdSchema }).strict();
const GameParams = z.object({ orgId: IdSchema, projectId: IdSchema }).strict();

/** Game teams: which games each member may open (owners and admins see all of them). */
@Controller('orgs/:orgId')
export class GameTeamsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(GAME_TEAMS) private readonly teams: GameTeamsService,
  ) {}

  @Get('game-access')
  async list(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<{ items: GameAccessDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.teams.list(ctx) };
  }

  @Put('game-access/:userId')
  async set(
    @Auth() auth: RequestAuth,
    @Meta() meta: RequestMeta,
    @Param(new ZodValidationPipe(MemberGamesParams)) params: { orgId: string; userId: string },
    @Body(new ZodValidationPipe(UpdateGameAccessSchema)) body: UpdateGameAccess,
  ): Promise<{ access: GameAccessDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { access: await this.teams.set(ctx, params.userId, body, meta) };
  }

  @Get('projects/:projectId/team')
  async team(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(GameParams)) params: { orgId: string; projectId: string },
  ): Promise<{ items: GameTeamMemberDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.teams.team(ctx, params.projectId) };
  }

  @Put('projects/:projectId/team')
  @HttpCode(204)
  async setTeam(
    @Auth() auth: RequestAuth,
    @Meta() meta: RequestMeta,
    @Param(new ZodValidationPipe(GameParams)) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(UpdateGameTeamSchema)) body: UpdateGameTeam,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.teams.setTeam(ctx, params.projectId, body, meta);
  }
}
