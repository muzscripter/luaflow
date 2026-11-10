import type { GameFeedbackService } from '@luaflow/analytics';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  GameFeedbackParamsSchema,
  GameFeedbackQuerySchema,
  GameFeedbackSettingsSchema,
  GameFeedbackThemesQuerySchema,
  ProjectParamsSchema,
  UpdateGameFeedbackSchema,
  type GameFeedbackItemDto,
  type GameFeedbackListDto,
  type GameFeedbackQuery,
  type GameFeedbackSettings,
  type GameFeedbackThemesDto,
  type GameFeedbackThemesQuery,
  type UpdateGameFeedback,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Put,
  Query,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta } from '../../common/decorators.js';
import { RequiresModule } from '../../common/module.guard.js';
import type { RequestAuth } from '../../common/request-context.js';
import { GAME_FEEDBACK, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { WRITE_LIMIT } from './limits.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const feedbackParams = new ZodValidationPipe(GameFeedbackParamsSchema);
type FeedbackParams = { orgId: string; projectId: string; feedbackId: string };

/** The in-game feedback inbox of one experience, sent by game servers through the SDK. */
@RequiresModule('feedback')
@Controller('orgs/:orgId/projects/:projectId/game-feedback')
export class GameFeedbackController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(GAME_FEEDBACK) private readonly feedback: GameFeedbackService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Query(new ZodValidationPipe(GameFeedbackQuerySchema)) query: GameFeedbackQuery,
  ): Promise<GameFeedbackListDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.feedback.list(ctx, params.projectId, query);
  }

  @Get('themes')
  async themes(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Query(new ZodValidationPipe(GameFeedbackThemesQuerySchema)) query: GameFeedbackThemesQuery,
  ): Promise<GameFeedbackThemesDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.feedback.themes(ctx, params.projectId, query.days);
  }

  @Put('settings')
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async settings(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(GameFeedbackSettingsSchema)) body: GameFeedbackSettings,
    @Meta() meta: RequestMeta,
  ): Promise<{ retentionDays: number }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.feedback.setRetention(ctx, params.projectId, body, meta);
  }

  @Patch(':feedbackId')
  @RouteConfig({ rateLimit: { max: 120, timeWindow: '1 minute' } })
  async update(
    @Auth() auth: RequestAuth,
    @Param(feedbackParams) params: FeedbackParams,
    @Body(new ZodValidationPipe(UpdateGameFeedbackSchema)) body: UpdateGameFeedback,
    @Meta() meta: RequestMeta,
  ): Promise<GameFeedbackItemDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.feedback.setStatus(ctx, params.projectId, params.feedbackId, body.status, meta);
  }

  @Delete(':feedbackId')
  @HttpCode(204)
  @RouteConfig({ rateLimit: { max: 120, timeWindow: '1 minute' } })
  async remove(
    @Auth() auth: RequestAuth,
    @Param(feedbackParams) params: FeedbackParams,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.feedback.remove(ctx, params.projectId, params.feedbackId, meta);
  }
}
