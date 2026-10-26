import { AppError } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { authorize, type Action, type AuthorizationRequest } from '@luaflow/policy';

/**
 * The policy engine as a service authorizer, for the worker, where there is no OrgsService.
 * Same decisions as OrgsService.assertAllowed; denials of privileged actions are not audited here
 * because an agent run records every denial itself.
 */
export class PolicyAuthorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'> = {},
  ): Promise<void> {
    const decision = authorize({
      actor: { type: 'user', userId: ctx.membership.userId },
      role: ctx.membership.role,
      action,
      ...extra,
    });
    return decision.allow
      ? Promise.resolve()
      : Promise.reject(new AppError('forbidden', 'You do not have permission to do that.'));
  }
}
