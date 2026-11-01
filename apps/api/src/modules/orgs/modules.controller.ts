import type { RequestMeta } from '@luaflow/audit-log';
import {
  OrgParamsSchema,
  SetStudioModuleRequestSchema,
  StudioModuleParamsSchema,
  type SetStudioModuleRequest,
  type StudioModuleId,
  type StudioModuleStateDto,
  type StudioModulesResponse,
} from '@luaflow/contracts';
import type { OrgsService, StudioModulesService } from '@luaflow/orgs';
import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ORGS, STUDIO_MODULES_SERVICE } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

/** Modules: optional parts of shipLua a studio turns on or off (menus only). */
@Controller('orgs/:orgId/modules')
export class StudioModulesController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(STUDIO_MODULES_SERVICE) private readonly modules: StudioModulesService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<StudioModulesResponse> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.modules.list(ctx) };
  }

  @Put(':moduleId')
  async set(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(StudioModuleParamsSchema))
    params: { orgId: string; moduleId: StudioModuleId },
    @Body(new ZodValidationPipe(SetStudioModuleRequestSchema)) body: SetStudioModuleRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ module: StudioModuleStateDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { module: await this.modules.set(ctx, params.moduleId, body.enabled, meta) };
  }
}
