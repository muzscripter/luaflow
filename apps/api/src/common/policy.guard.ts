import { AppError } from '@luaflow/contracts';
import type { PolicyService } from '@luaflow/identity';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { PUBLIC_ROUTE } from './decorators.js';
import { POLICIES } from './tokens.js';

/**
 * After SessionGuard: when Terms or Data Use versions changed, block normal authenticated use
 * until the member re-accepts. Policy read/accept, logout, account deletion, and /auth/me stay open.
 */
const ALLOWED_WHILE_PENDING =
  /^\/v1\/auth\/(me|logout|policies(?:\/.*)?|ai-improvement|account\/deletion|sessions(?:\/.*)?|email(?:\/.*)?|password\/change|mfa(?:\/.*)?|methods(?:\/.*)?|referral)$/;

@Injectable()
export class PolicyGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(POLICIES) private readonly policies: PolicyService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const auth = request.auth;
    if (!auth) return true;

    const path = request.url.split('?')[0] ?? request.url;
    if (ALLOWED_WHILE_PENDING.test(path)) return true;

    if (await this.policies.needsAcceptance(auth.user.id)) {
      throw new AppError(
        'forbidden',
        'Please review and accept the updated Terms of Service and Data Use Policy to continue.',
        [{ path: 'policies', message: 'needs_acceptance' }],
      );
    }
    return true;
  }
}
