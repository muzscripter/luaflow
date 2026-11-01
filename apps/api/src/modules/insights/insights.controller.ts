import type { RequestMeta } from '@luaflow/audit-log';
import {
  IdSchema,
  InsightFeedbackRequestSchema,
  InsightsQuerySchema,
  OrgParamsSchema,
  ProjectParamsSchema,
  ReleaseParamsSchema,
  SaveAnalyticsWebhookRequestSchema,
  SaveCampaignPlanRequestSchema,
  SuggestionsQuerySchema,
  StoreQuerySchema,
  type GameStoreDto,
  type StoreQuery,
  type AdReadinessDto,
  type AiSuggestionDto,
  type SuggestionsQuery,
  type AnalyticsAccessRowDto,
  type AnalyticsWebhookDto,
  type CampaignPlanDto,
  type InsightFeedbackRequest,
  type InsightSignalDto,
  type InsightsOverviewDto,
  type ReleaseImpactDto,
  type SaveCampaignPlanRequest,
} from '@luaflow/contracts';
import type {
  AnalyticsWebhooksService,
  CampaignsService,
  InsightsService,
  StoreService,
} from '@luaflow/health';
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
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ANALYTICS_WEBHOOKS, CAMPAIGNS, GAME_STORE, INSIGHTS, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const releaseParams = new ZodValidationPipe(ReleaseParamsSchema);
const insightsQuery = new ZodValidationPipe(InsightsQuerySchema);
const storeQuery = new ZodValidationPipe(StoreQuerySchema);
const planParams = new ZodValidationPipe(z.object({ orgId: IdSchema, planId: IdSchema }).strict());
const planList = new ZodValidationPipe(z.object({ projectId: IdSchema.optional() }).strict());
const webhookBody = new ZodValidationPipe(SaveAnalyticsWebhookRequestSchema.pick({ secret: true }));

@Controller('orgs/:orgId')
export class InsightsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(INSIGHTS) private readonly insights: InsightsService,
    @Inject(CAMPAIGNS) private readonly campaigns: CampaignsService,
    @Inject(ANALYTICS_WEBHOOKS) private readonly webhooks: AnalyticsWebhooksService,
    @Inject(GAME_STORE) private readonly store: StoreService,
  ) {}

  /** Game passes and developer products, read live from Roblox (read-only). */
  @Get('store')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  async gameStore(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(storeQuery) query: StoreQuery,
  ): Promise<GameStoreDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.store.list(ctx, query.projectId, { refresh: query.refresh === '1' });
  }

  @Get('insights')
  async overview(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(insightsQuery) query: { projectId: string },
  ): Promise<InsightsOverviewDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.insights.overview(ctx, query.projectId);
  }

  @Post('insights/refresh')
  @HttpCode(202)
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  async refresh(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(insightsQuery) body: { projectId: string },
    @Meta() meta: RequestMeta,
  ): Promise<InsightsOverviewDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.insights.requestRefresh(ctx, body.projectId, meta);
  }

  @Get('insights/access')
  async access(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ items: AnalyticsAccessRowDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.insights.access(ctx) };
  }

  @Get('insights/suggestions')
  async suggestions(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(new ZodValidationPipe(SuggestionsQuerySchema)) query: SuggestionsQuery,
  ): Promise<{ items: AiSuggestionDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.insights.suggestions(ctx, query) };
  }

  @Get('insights/signals')
  async signals(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ items: InsightSignalDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.insights.signals(ctx) };
  }

  @Put('insights/feedback')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  async rateInsight(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(InsightFeedbackRequestSchema)) body: InsightFeedbackRequest,
  ): Promise<{ helpful: boolean }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.insights.rateInsight(ctx, body);
  }

  @Get('insights/ad-readiness')
  async adReadiness(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(insightsQuery) query: { projectId: string },
  ): Promise<AdReadinessDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.insights.adReadiness(ctx, query.projectId);
  }

  @Get('releases/:releaseId/impact')
  async releaseImpact(
    @Auth() auth: RequestAuth,
    @Param(releaseParams) params: { orgId: string; releaseId: string },
  ): Promise<ReleaseImpactDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.insights.releaseImpact(ctx, params.releaseId);
  }

  // ───────────── Campaign plans (entered by members; never synced to an ad account) ─────────────

  @Get('campaign-plans')
  async listPlans(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(planList) query: { projectId?: string },
  ): Promise<{ items: CampaignPlanDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.campaigns.list(ctx, query.projectId) };
  }

  @Post('campaign-plans')
  async createPlan(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(SaveCampaignPlanRequestSchema)) body: SaveCampaignPlanRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ plan: CampaignPlanDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { plan: await this.campaigns.create(ctx, body, meta) };
  }

  @Patch('campaign-plans/:planId')
  async updatePlan(
    @Auth() auth: RequestAuth,
    @Param(planParams) params: { orgId: string; planId: string },
    @Body(new ZodValidationPipe(SaveCampaignPlanRequestSchema)) body: SaveCampaignPlanRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ plan: CampaignPlanDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { plan: await this.campaigns.update(ctx, params.planId, body, meta) };
  }

  @Delete('campaign-plans/:planId')
  @HttpCode(204)
  async removePlan(
    @Auth() auth: RequestAuth,
    @Param(planParams) params: { orgId: string; planId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.campaigns.remove(ctx, params.planId, meta);
  }

  // ───────────── Roblox alert webhook settings ─────────────

  @Get('projects/:projectId/analytics-webhook')
  async getWebhook(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<{ webhook: AnalyticsWebhookDto | null }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { webhook: await this.webhooks.get(ctx, params.projectId) };
  }

  @Put('projects/:projectId/analytics-webhook')
  async saveWebhook(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(webhookBody) body: { secret: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ webhook: AnalyticsWebhookDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      webhook: await this.webhooks.save(
        ctx,
        { projectId: params.projectId, secret: body.secret },
        meta,
      ),
    };
  }

  @Delete('projects/:projectId/analytics-webhook')
  @HttpCode(204)
  async removeWebhook(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.webhooks.remove(ctx, params.projectId, meta);
  }
}

/**
 * Where Roblox delivers analytics alerts. No session: the signature over the exact raw body,
 * checked against the secret sealed for this webhook, is the only proof the call came from Roblox.
 */
@Controller('webhooks/roblox')
export class RobloxWebhookController {
  constructor(@Inject(ANALYTICS_WEBHOOKS) private readonly webhooks: AnalyticsWebhooksService) {}

  @Public()
  @Post(':orgId/:webhookId')
  @RouteConfig({ rateLimit: { max: 120, timeWindow: '1 minute' } })
  async receive(
    @Param(new ZodValidationPipe(z.object({ orgId: IdSchema, webhookId: IdSchema }).strict()))
    params: { orgId: string; webhookId: string },
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<{ ok: boolean }> {
    const raw = (request as FastifyRequest & { rawBody?: string }).rawBody;
    const header = request.headers['roblox-signature'];
    const result = await this.webhooks.receive(
      params.orgId,
      params.webhookId,
      typeof header === 'string' ? header : undefined,
      raw ?? '',
    );
    if (result.status === 'accepted') {
      void reply.status(200);
      return { ok: true };
    }
    // Unknown and unsigned look the same from outside, so the URL cannot be probed.
    void reply.status(result.reason === 'malformed' ? 400 : 401);
    return { ok: false };
  }
}
