import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import { STUDIO_MODULES, type StudioModuleId, type StudioModuleStateDto } from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import type { MembershipContext, OrgsService } from './orgs.service.js';

/**
 * Which optional modules a studio uses. Every module is on until an owner or admin turns it
 * off; turning one off only hides its menu items, nothing is deleted.
 */
export class StudioModulesService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: Pick<OrgsService, 'assertAllowed'>,
  ) {}

  async list(ctx: MembershipContext): Promise<StudioModuleStateDto[]> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.studioModule.findMany({ where: { orgId } }),
    );
    const byId = new Map(rows.map((row) => [row.moduleId, row]));
    return STUDIO_MODULES.map((module) => {
      const row = byId.get(module.id);
      return {
        id: module.id,
        enabled: row?.enabled ?? true,
        updatedAt: row?.updatedAt.toISOString() ?? null,
      };
    });
  }

  async set(
    ctx: MembershipContext,
    moduleId: StudioModuleId,
    enabled: boolean,
    request: RequestMeta,
  ): Promise<StudioModuleStateDto> {
    await this.authorizer.assertAllowed(ctx, 'org.update', {}, request);
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const row = await withTenant(this.db, orgId, async (tx) => {
      const before = await tx.studioModule.findUnique({
        where: { orgId_moduleId: { orgId, moduleId } },
      });
      const saved = await tx.studioModule.upsert({
        where: { orgId_moduleId: { orgId, moduleId } },
        create: { orgId, moduleId, enabled, updatedById: userId },
        update: { enabled, updatedById: userId },
      });
      if ((before?.enabled ?? true) !== enabled) {
        await this.audit.record(
          {
            orgId,
            actor: { type: 'USER', userId },
            action: enabled ? 'org.module_enabled' : 'org.module_disabled',
            targetType: 'org',
            targetId: orgId,
            metadata: { module: moduleId },
            request,
          },
          tx,
        );
      }
      return saved;
    });
    return { id: moduleId, enabled: row.enabled, updatedAt: row.updatedAt.toISOString() };
  }
}
