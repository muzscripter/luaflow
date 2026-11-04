import {
  HomeInsightFeedbackRequestSchema,
  HomeInsightParamsSchema,
  OrgParamsSchema,
  type HomeInsightFeedbackRequest,
  type HomeInsightsDto,
} from '@luaflow/contracts';
import type { HomeInsightsService } from '@luaflow/health';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { HOME_INSIGHTS, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const cardParams = new ZodValidationPipe(HomeInsightParamsSchema);
type CardParams = { orgId: string; cardId: string };

/** Today's insight cards on Home. The worker writes them; members read, rate and dismiss. */
@Controller('orgs/:orgId/home-insights')
export class HomeInsightsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(HOME_INSIGHTS) private readonly insights: HomeInsightsService,
  ) {}

  @Get()
  async today(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<HomeInsightsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.insights.today(ctx);
  }

  @Put(':cardId/feedback')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  async rate(
    @Auth() auth: RequestAuth,
    @Param(cardParams) params: CardParams,
    @Body(new ZodValidationPipe(HomeInsightFeedbackRequestSchema)) body: HomeInsightFeedbackRequest,
  ): Promise<{ helpful: boolean }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.insights.rate(ctx, params.cardId, body.helpful);
  }

  @Post(':cardId/dismiss')
  @HttpCode(204)
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  async dismiss(@Auth() auth: RequestAuth, @Param(cardParams) params: CardParams): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.insights.dismiss(ctx, params.cardId);
  }
}
