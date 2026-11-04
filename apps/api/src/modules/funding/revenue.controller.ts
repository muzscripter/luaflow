import { ProjectParamsSchema, type FundingRevenueDto } from '@luaflow/contracts';
import type { FundingService } from '@luaflow/funding';
import type { OrgsService } from '@luaflow/orgs';
import { Controller, Get, Inject, Param } from '@nestjs/common';
import { Auth } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { FUNDING, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

/**
 * Stored Roblox revenue for the core Game Overview. Not part of the Campaigns module, so it stays
 * reachable when Campaigns is turned off; it returns no budgets or spend.
 */
@Controller('orgs/:orgId/projects/:projectId/revenue')
export class RevenueController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(FUNDING) private readonly funding: FundingService,
  ) {}

  @Get()
  async revenue(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(ProjectParamsSchema)) params: { orgId: string; projectId: string },
  ): Promise<{ revenue: FundingRevenueDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { revenue: await this.funding.revenue(ctx, params.projectId) };
  }
}
