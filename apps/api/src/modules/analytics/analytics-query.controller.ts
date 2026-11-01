import {
  UpdateTimingService,
  type AnalyticsQueryService,
  type AnomaliesService,
  type DashboardsService,
  type SavedAnalysesService,
} from '@luaflow/analytics';
import {
  AnalysisParamsSchema,
  AnalyticsEnvironmentSchema,
  AnalyticsQuerySchema,
  AnomalyParamsSchema,
  DashboardParamsSchema,
  DistributionQuerySchema,
  FirstMinutesQuerySchema,
  PriceSimQuerySchema,
  FunnelQuerySchema,
  ProductsQuerySchema,
  ProjectParamsSchema,
  RetentionQuerySchema,
  SaveAnalysisRequestSchema,
  SaveDashboardRequestSchema,
  UpdateAnomalyRequestSchema,
  type AnalyticsQuery,
  type AnomalyDto,
  type DashboardDto,
  type DistributionQuery,
  type DistributionResultDto,
  type FirstMinutesQuery,
  type FirstMinutesResultDto,
  type PriceSimQuery,
  type PriceSimResultDto,
  type FunnelQuery,
  type FunnelResultDto,
  type FunnelStatusDto,
  type MetricDefinitionDto,
  type ProductsResultDto,
  type QueryResultDto,
  type RealtimeDto,
  type RetentionQuery,
  type RetentionResultDto,
  type SaveAnalysisRequest,
  type SaveDashboardRequest,
  type SavedAnalysisDto,
  type UpdateTimingDto,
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
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { z } from 'zod';
import { Auth } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import {
  ANALYTICS_ANOMALIES,
  ANALYTICS_DASHBOARDS,
  ANALYTICS_QUERY,
  ANALYTICS_SAVED,
  ORGS,
} from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

type ProjectParams = { orgId: string; projectId: string };

const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const analysisParams = new ZodValidationPipe(AnalysisParamsSchema);
const dashboardParams = new ZodValidationPipe(DashboardParamsSchema);
const realtimeQuery = new ZodValidationPipe(
  z.object({ environment: AnalyticsEnvironmentSchema.default('LIVE') }).strict(),
);
const anomalyList = new ZodValidationPipe(
  z.object({ status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']).optional() }).strict(),
);
/** Aggregations are heavier than ordinary reads. */
const QUERY_LIMIT = { rateLimit: { max: 120, timeWindow: '1 minute' } };

/** Explore, realtime, funnels, retention, distributions, products, saved items and anomalies. */
@Controller('orgs/:orgId/projects/:projectId/analytics')
export class AnalyticsQueryController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(ANALYTICS_QUERY) private readonly analytics: AnalyticsQueryService,
    @Inject(ANALYTICS_SAVED) private readonly saved: SavedAnalysesService,
    @Inject(ANALYTICS_DASHBOARDS) private readonly dashboards: DashboardsService,
    @Inject(ANALYTICS_ANOMALIES) private readonly anomalies: AnomaliesService,
  ) {}

  private context(auth: RequestAuth, params: { orgId: string }) {
    return this.orgs.getMembershipContext(params.orgId, auth.user.id);
  }

  /** When this game's players are on and a good moment to ship, for the update planner. */
  @Get('update-timing')
  @RouteConfig(QUERY_LIMIT)
  async updateTiming(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
  ): Promise<UpdateTimingDto> {
    const ctx = await this.context(auth, params);
    return new UpdateTimingService(this.analytics).timing(ctx, params.projectId);
  }

  @Get('metrics')
  async metrics(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
  ): Promise<{ items: MetricDefinitionDto[] }> {
    return { items: await this.analytics.metrics(await this.context(auth, params)) };
  }

  @Post('query')
  @HttpCode(200)
  @RouteConfig(QUERY_LIMIT)
  async query(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(AnalyticsQuerySchema)) body: AnalyticsQuery,
  ): Promise<QueryResultDto> {
    return this.analytics.query(await this.context(auth, params), params.projectId, body);
  }

  @Get('realtime')
  @RouteConfig(QUERY_LIMIT)
  async realtime(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Query(realtimeQuery) query: { environment: 'LIVE' | 'TEST' },
  ): Promise<RealtimeDto> {
    return this.analytics.realtime(
      await this.context(auth, params),
      params.projectId,
      query.environment,
    );
  }

  @Post('funnels/query')
  @HttpCode(200)
  @RouteConfig(QUERY_LIMIT)
  async funnel(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(FunnelQuerySchema)) body: FunnelQuery,
  ): Promise<FunnelResultDto> {
    return this.analytics.funnel(await this.context(auth, params), params.projectId, body);
  }

  /** New players' first 10 minutes from SDK events: the common path and where players stop. */
  @Post('first-minutes')
  @HttpCode(200)
  @RouteConfig(QUERY_LIMIT)
  async firstMinutes(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(FirstMinutesQuerySchema)) body: FirstMinutesQuery,
  ): Promise<FirstMinutesResultDto> {
    return this.analytics.firstMinutes(await this.context(auth, params), params.projectId, body);
  }

  /** Real buyers of the top products, grouped for the price simulator (no player keys). */
  @Post('price-sim')
  @HttpCode(200)
  @RouteConfig(QUERY_LIMIT)
  async priceSim(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(PriceSimQuerySchema)) body: PriceSimQuery,
  ): Promise<PriceSimResultDto> {
    return this.analytics.priceSim(await this.context(auth, params), params.projectId, body);
  }

  /** Created / receiving / active for each saved funnel, from the last week of LIVE events. */
  @Get('funnels/status')
  @RouteConfig(QUERY_LIMIT)
  async funnelStatus(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
  ): Promise<{ items: FunnelStatusDto[] }> {
    const ctx = await this.context(auth, params);
    return { items: await this.saved.funnelStatuses(ctx, params.projectId) };
  }

  @Post('retention')
  @HttpCode(200)
  @RouteConfig(QUERY_LIMIT)
  async retention(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(RetentionQuerySchema)) body: RetentionQuery,
  ): Promise<RetentionResultDto> {
    return this.analytics.retention(await this.context(auth, params), params.projectId, body);
  }

  @Post('distributions')
  @HttpCode(200)
  @RouteConfig(QUERY_LIMIT)
  async distribution(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(DistributionQuerySchema)) body: DistributionQuery,
  ): Promise<DistributionResultDto> {
    return this.analytics.distribution(await this.context(auth, params), params.projectId, body);
  }

  @Get('products')
  @RouteConfig(QUERY_LIMIT)
  async products(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Query(new ZodValidationPipe(ProductsQuerySchema)) query: { from: string; to: string },
  ): Promise<ProductsResultDto> {
    return this.analytics.products(await this.context(auth, params), params.projectId, query);
  }

  // ───────────── Saved queries and funnels ─────────────

  @Get('saved')
  async listSaved(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
  ): Promise<{ items: SavedAnalysisDto[] }> {
    return { items: await this.saved.list(await this.context(auth, params), params.projectId) };
  }

  @Post('saved')
  async createSaved(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(SaveAnalysisRequestSchema)) body: SaveAnalysisRequest,
  ): Promise<{ analysis: SavedAnalysisDto }> {
    const ctx = await this.context(auth, params);
    return { analysis: await this.saved.create(ctx, params.projectId, body) };
  }

  @Patch('saved/:analysisId')
  async updateSaved(
    @Auth() auth: RequestAuth,
    @Param(analysisParams) params: ProjectParams & { analysisId: string },
    @Body(new ZodValidationPipe(SaveAnalysisRequestSchema)) body: SaveAnalysisRequest,
  ): Promise<{ analysis: SavedAnalysisDto }> {
    const ctx = await this.context(auth, params);
    return {
      analysis: await this.saved.update(ctx, params.projectId, params.analysisId, body),
    };
  }

  @Delete('saved/:analysisId')
  @HttpCode(204)
  async removeSaved(
    @Auth() auth: RequestAuth,
    @Param(analysisParams) params: ProjectParams & { analysisId: string },
  ): Promise<void> {
    await this.saved.remove(await this.context(auth, params), params.projectId, params.analysisId);
  }

  // ───────────── Dashboards ─────────────

  @Get('dashboards')
  async listDashboards(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
  ): Promise<{ items: DashboardDto[] }> {
    return {
      items: await this.dashboards.list(await this.context(auth, params), params.projectId),
    };
  }

  @Post('dashboards')
  async createDashboard(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(SaveDashboardRequestSchema)) body: SaveDashboardRequest,
  ): Promise<{ dashboard: DashboardDto }> {
    const ctx = await this.context(auth, params);
    return { dashboard: await this.dashboards.create(ctx, params.projectId, body) };
  }

  @Get('dashboards/:dashboardId')
  async getDashboard(
    @Auth() auth: RequestAuth,
    @Param(dashboardParams) params: ProjectParams & { dashboardId: string },
  ): Promise<{ dashboard: DashboardDto }> {
    const ctx = await this.context(auth, params);
    return { dashboard: await this.dashboards.get(ctx, params.projectId, params.dashboardId) };
  }

  @Put('dashboards/:dashboardId')
  async updateDashboard(
    @Auth() auth: RequestAuth,
    @Param(dashboardParams) params: ProjectParams & { dashboardId: string },
    @Body(new ZodValidationPipe(SaveDashboardRequestSchema)) body: SaveDashboardRequest,
  ): Promise<{ dashboard: DashboardDto }> {
    const ctx = await this.context(auth, params);
    return {
      dashboard: await this.dashboards.update(ctx, params.projectId, params.dashboardId, body),
    };
  }

  @Delete('dashboards/:dashboardId')
  @HttpCode(204)
  async removeDashboard(
    @Auth() auth: RequestAuth,
    @Param(dashboardParams) params: ProjectParams & { dashboardId: string },
  ): Promise<void> {
    const ctx = await this.context(auth, params);
    await this.dashboards.remove(ctx, params.projectId, params.dashboardId);
  }

  // ───────────── Anomalies ─────────────

  @Get('anomalies')
  async listAnomalies(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Query(anomalyList) query: { status?: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' },
  ): Promise<{ items: AnomalyDto[] }> {
    const ctx = await this.context(auth, params);
    return { items: await this.anomalies.list(ctx, params.projectId, query) };
  }

  @Patch('anomalies/:anomalyId')
  async updateAnomaly(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(AnomalyParamsSchema))
    params: ProjectParams & { anomalyId: string },
    @Body(new ZodValidationPipe(UpdateAnomalyRequestSchema))
    body: { status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' },
  ): Promise<{ anomaly: AnomalyDto }> {
    const ctx = await this.context(auth, params);
    return {
      anomaly: await this.anomalies.update(ctx, params.projectId, params.anomalyId, body),
    };
  }
}
