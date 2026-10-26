import type { AuditLogService } from '@luaflow/audit-log';
import {
  AuditLogQuerySchema,
  OrgParamsSchema,
  type AuditLogEntry,
  type AuditLogQuery,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { AUDIT_LOG, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { RequestMeta } from '@luaflow/audit-log';

@Controller('orgs/:orgId/audit-log')
export class AuditLogController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(AUDIT_LOG) private readonly audit: AuditLogService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Query(new ZodValidationPipe(AuditLogQuerySchema)) query: AuditLogQuery,
    @Meta() meta: RequestMeta,
  ): Promise<{ items: AuditLogEntry[]; nextCursor: string | null }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.orgs.assertAllowed(ctx, 'audit_log.read', {}, meta);
    return this.audit.listForOrg(ctx.org.id, query);
  }
}
