import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  MODULE_DISABLED_MESSAGE,
  STUDIO_MODULES,
  type StudioModuleId,
  type StudioModuleStateDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import type { MembershipContext, OrgsService } from './orgs.service.js';

/**
 * Which optional modules a studio uses. Every module is on until an owner or admin turns it
 * off; turning one off hides its menu items and closes its API routes and AI tools. Nothing is
 * deleted.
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

  /**
   * The modules a studio turned off. No permission check: callers pass a studio id from a
   * membership they already verified, and the answer is only used to refuse.
   */
  async disabled(orgId: string): Promise<Set<StudioModuleId>> {
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.studioModule.findMany({ where: { orgId, enabled: false }, select: { moduleId: true } }),
    );
    const known = new Set<string>(STUDIO_MODULES.map((m) => m.id));
    return new Set(
      rows.map((row) => row.moduleId).filter((id): id is StudioModuleId => known.has(id)),
    );
  }

  /** Throws `module_disabled` (403) when the studio turned this module off. */
  async assertEnabled(orgId: string, moduleId: StudioModuleId): Promise<void> {
    assertModuleEnabled(await this.disabled(orgId), moduleId);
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

/** The one refusal for a module that is off, shared by the API guard and the AI tools. */
export function assertModuleEnabled(
  disabled: ReadonlySet<StudioModuleId>,
  moduleId: StudioModuleId,
): void {
  if (disabled.has(moduleId)) throw new AppError('module_disabled', MODULE_DISABLED_MESSAGE);
}
