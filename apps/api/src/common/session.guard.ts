import { AppError } from '@luaflow/contracts';
import type { IdentityService } from '@luaflow/identity';
import { timingSafeEqualStrings } from '@luaflow/security';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { PUBLIC_ROUTE } from './decorators.js';
import { sessionCookieName } from './session-cookie.js';
import { CONFIG, IDENTITY } from './tokens.js';
import type { AppConfig } from '@luaflow/config';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global guard: resolves the session cookie and, for unsafe methods, verifies the
 * session-bound CSRF token. Routes are private unless marked @Public().
 */
@Injectable()
export class SessionGuard implements CanActivate {
  private readonly cookieName: string;

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(IDENTITY) private readonly identity: IdentityService,
    @Inject(CONFIG) config: AppConfig,
  ) {
    this.cookieName = sessionCookieName(config);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);

    const token = request.cookies[this.cookieName];
    const session = token
      ? await this.identity.authenticate(token, {
          ipAddress: request.ip,
          deviceToken: request.deviceToken,
        })
      : null;
    if (session) {
      request.auth = session;
    }
    if (isPublic) {
      return true;
    }
    if (!session) {
      throw new AppError('unauthenticated', 'Sign in to continue.');
    }
    if (!SAFE_METHODS.has(request.method)) {
      const header = request.headers['x-csrf-token'];
      if (typeof header !== 'string' || !timingSafeEqualStrings(header, session.csrfToken)) {
        throw new AppError(
          'csrf_failed',
          'Missing or invalid CSRF token. Reload the page and try again.',
        );
      }
    }
    return true;
  }
}
