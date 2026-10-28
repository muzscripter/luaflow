import { isAction, rolesFor, type Action } from './actions.js';
import { isRole, outranksOrEquals, type OrgRole } from './roles.js';

export type Actor =
  | { type: 'user'; userId: string }
  | { type: 'agent'; agentRunId: string; onBehalfOfUserId: string }
  | { type: 'system'; reason: string };

/** The membership being acted upon, for member.* actions. */
export interface MemberTarget {
  userId: string;
  role: OrgRole;
  /** Number of OWNER memberships in the org, including the target if it is an owner. */
  ownerCount: number;
}

export interface AuthorizationRequest {
  actor: Actor;
  /** The actor's role in the organization, or null if not a member. */
  role: OrgRole | null;
  action: Action;
  target?: MemberTarget;
  /** For member.change_role / member.invite: the role being granted. */
  grantedRole?: OrgRole;
  /** For approvals: the user who requested the agent run. */
  requestedByUserId?: string;
}

export type DenyReason =
  | 'unknown_action'
  | 'not_member'
  | 'role_insufficient'
  | 'actor_not_human'
  | 'self_role_change'
  | 'owner_target_requires_owner'
  | 'grant_exceeds_actor'
  | 'last_owner'
  | 'self_approval'
  | 'target_required';

export type Decision = { allow: true } | { allow: false; reason: DenyReason };

const deny = (reason: DenyReason): Decision => ({ allow: false, reason });
const ALLOW: Decision = { allow: true };

const HUMAN_ONLY_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  'agent.approval.decide.development',
  'agent.approval.decide.production',
  'member.invite',
  'member.remove',
  'member.change_role',
  'member.games',
  'org.delete',
  'org.transfer_ownership',
  'connection.create',
  'connection.revoke',
  'billing.manage',
  'funding.manage',
  'analytics.webhook.manage',
  'analytics.sdk.manage',
  'experiment.launch',
  'remote_config.publish',
]);

/**
 * Deterministic, side-effect-free authorization. Same input, same output.
 * Callers log denials; this function never throws for a well-typed request.
 */
export function authorize(request: AuthorizationRequest): Decision {
  const { actor, role, action } = request;

  if (!isAction(action)) {
    return deny('unknown_action');
  }
  if (role === null || !isRole(role)) {
    return deny('not_member');
  }
  if (actor.type !== 'user' && HUMAN_ONLY_ACTIONS.has(action)) {
    return deny('actor_not_human');
  }
  if (!rolesFor(action).includes(role)) {
    return deny('role_insufficient');
  }

  switch (action) {
    case 'member.change_role':
      return authorizeRoleChange(request, role);
    case 'member.remove':
      return authorizeRemoval(request, role);
    case 'member.leave':
      return authorizeLeave(request);
    case 'member.invite':
      return authorizeInvite(request, role);
    case 'agent.approval.decide.development':
    case 'agent.approval.decide.production':
      return authorizeApproval(request);
    default:
      return ALLOW;
  }
}

function actorUserId(actor: Actor): string | undefined {
  return actor.type === 'user' ? actor.userId : undefined;
}

function authorizeRoleChange(request: AuthorizationRequest, role: OrgRole): Decision {
  const { target, grantedRole } = request;
  if (!target || !grantedRole) {
    return deny('target_required');
  }
  if (target.userId === actorUserId(request.actor)) {
    return deny('self_role_change');
  }
  if ((target.role === 'OWNER' || grantedRole === 'OWNER') && role !== 'OWNER') {
    return deny('owner_target_requires_owner');
  }
  if (!outranksOrEquals(role, grantedRole)) {
    return deny('grant_exceeds_actor');
  }
  if (target.role === 'OWNER' && grantedRole !== 'OWNER' && target.ownerCount <= 1) {
    return deny('last_owner');
  }
  return ALLOW;
}

function authorizeRemoval(request: AuthorizationRequest, role: OrgRole): Decision {
  const { target } = request;
  if (!target) {
    return deny('target_required');
  }
  if (target.role === 'OWNER' && role !== 'OWNER') {
    return deny('owner_target_requires_owner');
  }
  if (target.role === 'OWNER' && target.ownerCount <= 1) {
    return deny('last_owner');
  }
  return ALLOW;
}

function authorizeLeave(request: AuthorizationRequest): Decision {
  const { target } = request;
  if (!target) {
    return deny('target_required');
  }
  if (target.role === 'OWNER' && target.ownerCount <= 1) {
    return deny('last_owner');
  }
  return ALLOW;
}

function authorizeInvite(request: AuthorizationRequest, role: OrgRole): Decision {
  const { grantedRole } = request;
  if (!grantedRole) {
    return deny('target_required');
  }
  if (grantedRole === 'OWNER' && role !== 'OWNER') {
    return deny('owner_target_requires_owner');
  }
  if (!outranksOrEquals(role, grantedRole)) {
    return deny('grant_exceeds_actor');
  }
  return ALLOW;
}

function authorizeApproval(request: AuthorizationRequest): Decision {
  if (
    request.action === 'agent.approval.decide.production' &&
    request.requestedByUserId !== undefined &&
    request.requestedByUserId === actorUserId(request.actor)
  ) {
    return deny('self_approval');
  }
  return ALLOW;
}
