import {
  IdSchema,
  OrgParamsSchema,
  type ApprovalTrailDto,
  type ApprovalsDto,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import type { WorkService } from '@luaflow/work';
import { Controller, Get, Inject, Param } from '@nestjs/common';
import { z } from 'zod';
import { Auth } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ORGS, WORK } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);

/**
 * The Approvals inbox: what agents and AI tools propose, and its audit trail. Session only; the
 * decisions themselves are the existing accept and dismiss routes.
 */
@Controller()
export class ApprovalsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(WORK) private readonly work: WorkService,
  ) {}

  @Get('orgs/:orgId/approvals')
  async list(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<ApprovalsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.work.listApprovals(ctx);
  }

  @Get('orgs/:orgId/approvals/:draftId/trail')
  async trail(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(z.object({ orgId: IdSchema, draftId: IdSchema }).strict()))
    params: { orgId: string; draftId: string },
  ): Promise<ApprovalTrailDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.work.draftTrail(ctx, params.draftId);
  }
}
