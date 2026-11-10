import type { RequestMeta } from '@luaflow/audit-log';
import {
  CreateFundingBudgetRequestSchema,
  CreateFundingSpendRequestSchema,
  FundingBudgetParamsSchema,
  FundingSpendParamsSchema,
  ProjectParamsSchema,
  UpdateFundingBudgetRequestSchema,
  UpdateFundingSpendRequestSchema,
  type CreateFundingBudgetRequest,
  type CreateFundingSpendRequest,
  type FundingBudgetDto,
  type FundingOverviewDto,
  type FundingSpendEntryDto,
  type UpdateFundingBudgetRequest,
  type UpdateFundingSpendRequest,
} from '@luaflow/contracts';
import type { FundingService } from '@luaflow/funding';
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
} from '@nestjs/common';
import { Auth, Meta } from '../../common/decorators.js';
import { RequiresModule } from '../../common/module.guard.js';
import type { RequestAuth } from '../../common/request-context.js';
import { FUNDING, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const budgetParams = new ZodValidationPipe(FundingBudgetParamsSchema);
const spendParams = new ZodValidationPipe(FundingSpendParamsSchema);

@RequiresModule('campaigns')
@Controller('orgs/:orgId/projects/:projectId/funding')
export class FundingController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(FUNDING) private readonly funding: FundingService,
  ) {}

  @Get()
  async overview(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<FundingOverviewDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.funding.overview(ctx, params.projectId);
  }

  @Post('budgets')
  async createBudget(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(CreateFundingBudgetRequestSchema)) body: CreateFundingBudgetRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ budget: FundingBudgetDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { budget: await this.funding.createBudget(ctx, params.projectId, body, meta) };
  }

  @Patch('budgets/:budgetId')
  async updateBudget(
    @Auth() auth: RequestAuth,
    @Param(budgetParams) params: { orgId: string; projectId: string; budgetId: string },
    @Body(new ZodValidationPipe(UpdateFundingBudgetRequestSchema)) body: UpdateFundingBudgetRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ budget: FundingBudgetDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      budget: await this.funding.updateBudget(ctx, params.projectId, params.budgetId, body, meta),
    };
  }

  @Delete('budgets/:budgetId')
  @HttpCode(204)
  async deleteBudget(
    @Auth() auth: RequestAuth,
    @Param(budgetParams) params: { orgId: string; projectId: string; budgetId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.funding.deleteBudget(ctx, params.projectId, params.budgetId, meta);
  }

  @Post('spend')
  async createSpend(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(CreateFundingSpendRequestSchema)) body: CreateFundingSpendRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ entry: FundingSpendEntryDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { entry: await this.funding.createSpend(ctx, params.projectId, body, meta) };
  }

  @Patch('spend/:entryId')
  async updateSpend(
    @Auth() auth: RequestAuth,
    @Param(spendParams) params: { orgId: string; projectId: string; entryId: string },
    @Body(new ZodValidationPipe(UpdateFundingSpendRequestSchema)) body: UpdateFundingSpendRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ entry: FundingSpendEntryDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      entry: await this.funding.updateSpend(ctx, params.projectId, params.entryId, body, meta),
    };
  }

  @Delete('spend/:entryId')
  @HttpCode(204)
  async deleteSpend(
    @Auth() auth: RequestAuth,
    @Param(spendParams) params: { orgId: string; projectId: string; entryId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.funding.deleteSpend(ctx, params.projectId, params.entryId, meta);
  }
}
