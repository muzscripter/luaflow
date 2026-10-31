import type { AuthResponse, OrgRoleDto } from '@luaflow/contracts';
import { ApiError } from './api';

/** What an owner or admin still has to do before the API serves this studio's data. */
export interface SetupGate {
  /** Studio requests fail with `mfa_required` until two-step is on. */
  blocked: boolean;
  needsMfa: boolean;
  /** Shown next to the two-step step; the email itself does not block studio data. */
  needsEmail: boolean;
}

export const OPEN_GATE: SetupGate = { blocked: false, needsMfa: false, needsEmail: false };

/** Mirrors the API rule in OrgsService.assertAllowed; the API stays the source of truth. */
export function setupGateFor(me: AuthResponse | null | undefined, role: OrgRoleDto): SetupGate {
  if (!me) return OPEN_GATE;
  const privileged = role === 'OWNER' || role === 'ADMIN';
  const blocked = me.privilegedMfaEnforced === true && privileged && me.mfaEnabled === false;
  if (!blocked) return OPEN_GATE;
  return { blocked, needsMfa: true, needsEmail: !me.user.emailVerified };
}

/** The API refused because of the gate (a 403 that is not about the member's role). */
export function isSetupGateError(error: unknown): boolean {
  return error instanceof ApiError && error.body.code === 'mfa_required';
}
