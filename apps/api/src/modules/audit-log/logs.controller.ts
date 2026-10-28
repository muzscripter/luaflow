import type { RequestMeta, SystemLogService } from '@luaflow/audit-log';
import {
  OrgParamsSchema,
  SystemLogQuerySchema,
  type SystemLogEntry,
  type SystemLogQuery,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ORGS, SYSTEM_LOG } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

/** Logs: background jobs and connection problems for one studio. */
@Controller('orgs/:orgId/logs')
export class LogsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(SYSTEM_LOG) private readonly logs: SystemLogService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Query(new ZodValidationPipe(SystemLogQuerySchema)) query: SystemLogQuery,
    @Meta() meta: RequestMeta,
  ): Promise<{ items: SystemLogEntry[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.orgs.assertAllowed(ctx, 'logs.read', {}, meta);
    return this.logs.list(ctx.org.id, query);
  }
}
