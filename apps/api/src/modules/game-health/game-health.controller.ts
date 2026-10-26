import type { RequestMeta } from '@luaflow/audit-log';
import {
  ProjectParamsSchema,
  type HealthOverviewDto,
  type HealthReportDto,
} from '@luaflow/contracts';
import type { HealthService } from '@luaflow/health';
import type { OrgsService } from '@luaflow/orgs';
import { Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { HEALTH, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);

@Controller('orgs/:orgId/projects/:projectId/health')
export class GameHealthController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(HEALTH) private readonly health: HealthService,
  ) {}

  @Get()
  async overview(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<HealthOverviewDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.health.overview(ctx, params.projectId);
  }

  @Post('refresh')
  @HttpCode(202)
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  async refresh(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ report: HealthReportDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { report: await this.health.refresh(ctx, params.projectId, meta) };
  }
}
