import { IdSchema, type StudioModuleId } from '@luaflow/contracts';
import { assertModuleEnabled, type OrgsService, type StudioModulesService } from '@luaflow/orgs';
import {
  Inject,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { ORGS, STUDIO_MODULES_SERVICE } from './tokens.js';

const REQUIRES_MODULE = 'luaflow:requires-module';

/**
 * Marks a studio route (`orgs/:orgId/...`) as part of an optional module: while the studio has
 * it turned off, reads and writes are refused with `module_disabled`.
 */
export const RequiresModule = (moduleId: StudioModuleId) => SetMetadata(REQUIRES_MODULE, moduleId);

/** The studio's turned-off modules, read once per request. */
const perRequest = new WeakMap<FastifyRequest, Promise<Set<StudioModuleId>>>();

/**
 * Global guard after SessionGuard and GameAccessGuard, for routes marked `@RequiresModule`.
 * Non-members get the usual 404 first; members of a studio that turned the module off get 403
 * `module_disabled`. The Modules routes themselves are never marked, so a module can always be
 * turned back on.
 */
@Injectable()
export class ModuleGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(STUDIO_MODULES_SERVICE) private readonly modules: StudioModulesService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const moduleId = this.reflector.getAllAndOverride<StudioModuleId | undefined>(REQUIRES_MODULE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!moduleId) return true;
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const orgId = (request.params as Record<string, unknown> | undefined)?.orgId;
    // A malformed id is left to the route's own validation (400).
    if (!request.auth || !IdSchema.safeParse(orgId).success) return true;
    const studio = orgId as string;
    // Tenant check first: a non-member learns nothing about the studio's modules.
    await this.orgs.getMembershipContext(studio, request.auth.user.id);
    let disabled = perRequest.get(request);
    if (!disabled) {
      disabled = this.modules.disabled(studio);
      perRequest.set(request, disabled);
    }
    assertModuleEnabled(await disabled, moduleId);
    return true;
  }
}
