import type { RequestMeta } from '@luaflow/audit-log';
import type { MembershipContext } from '@luaflow/orgs';
import type { Action, AuthorizationRequest } from '@luaflow/policy';

/** Policy enforcement point shared with the orgs domain (implemented by OrgsService). */
export interface Authorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}
