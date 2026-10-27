import { assertGame, type OrgsService } from '@luaflow/orgs';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ORGS } from './tokens.js';

/** Request keys that name a game: route params, query string and top-level body fields. */
const GAME_KEYS = ['projectId', 'contextProjectId'] as const;

function gameIds(request: FastifyRequest): string[] {
  const ids = new Set<string>();
  for (const source of [request.params, request.query, request.body]) {
    if (!source || typeof source !== 'object') continue;
    for (const key of GAME_KEYS) {
      const value = (source as Record<string, unknown>)[key];
      if (typeof value === 'string' && value !== '') ids.add(value);
    }
    const many = (source as Record<string, unknown>).projectIds;
    if (Array.isArray(many)) {
      for (const value of many) if (typeof value === 'string') ids.add(value);
    }
  }
  return [...ids];
}

/**
 * Global guard after SessionGuard: on a studio route that names a game, a member limited to
 * some games gets the same 404 as for a game that does not exist. Lists and routes that reach a
 * game through another id (a task, a run) filter in their services.
 */
@Injectable()
export class GameAccessGuard implements CanActivate {
  constructor(@Inject(ORGS) private readonly orgs: OrgsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const orgId = (request.params as Record<string, unknown> | undefined)?.orgId;
    if (!request.auth || typeof orgId !== 'string') return true;
    const ids = gameIds(request);
    if (ids.length === 0) return true;
    // Non-members get the usual 404 here, as they would from the controller.
    const ctx = await this.orgs.getMembershipContext(orgId, request.auth.user.id);
    for (const id of ids) assertGame(ctx, id);
    return true;
  }
}
