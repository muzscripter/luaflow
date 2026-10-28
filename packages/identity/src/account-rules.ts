/**
 * Rules for deleting a ShipLua account.
 *
 * A person may delete their own account unless they are the only owner of a studio that still
 * has other members. Those members would be left with a studio nobody can administer. They
 * transfer ownership first (change another member to owner). Studios where they are the only
 * member are closed (soft-deleted) with the account. Other studios lose only this membership.
 * Nothing another member created is deleted.
 */

export const RECENT_SIGN_IN_MS = 15 * 60 * 1000;

export interface DeletionMembership {
  orgId: string;
  orgName: string;
  role: string;
  /** Members of the studio, including this person. */
  memberCount: number;
  /** Owners of the studio, including this person when they are an owner. */
  ownerCount: number;
}

/** The studio that blocks deletion, if this person is its only owner and it still has others. */
export function blockingStudio(
  memberships: readonly DeletionMembership[],
): { orgId: string; orgName: string } | null {
  for (const membership of memberships) {
    if (membership.role === 'OWNER' && membership.ownerCount <= 1 && membership.memberCount > 1) {
      return { orgId: membership.orgId, orgName: membership.orgName };
    }
  }
  return null;
}

/** Studios this person is the only member of. Closing them leaves nobody behind. */
export function studiosToClose(memberships: readonly DeletionMembership[]): string[] {
  return memberships
    .filter((membership) => membership.memberCount <= 1)
    .map((membership) => membership.orgId);
}

export type DeletionCredential =
  { ok: true } | { ok: false; reason: 'password' | 'recent_sign_in' };

/**
 * A password account must send the current password. An account with no password (Roblox or
 * Google only) must have started this session within {@link RECENT_SIGN_IN_MS}, so a stolen
 * long-lived cookie cannot delete the account on its own.
 */
export function deletionCredentialOk(input: {
  hasPassword: boolean;
  passwordOk: boolean;
  sessionAgeMs: number;
}): DeletionCredential {
  if (input.hasPassword) {
    return input.passwordOk ? { ok: true } : { ok: false, reason: 'password' };
  }
  if (input.sessionAgeMs >= 0 && input.sessionAgeMs <= RECENT_SIGN_IN_MS) {
    return { ok: true };
  }
  return { ok: false, reason: 'recent_sign_in' };
}

/** Unique stand-in for the real email. The address cannot be used to sign up. */
export function tombstoneEmail(userId: string): string {
  return `deleted+${userId}@users.invalid`;
}
