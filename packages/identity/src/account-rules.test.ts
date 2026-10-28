import { describe, expect, it } from 'vitest';
import {
  RECENT_SIGN_IN_MS,
  blockingStudio,
  deletionCredentialOk,
  studiosToClose,
  tombstoneEmail,
} from './account-rules.js';

const studio = (
  partial: Partial<{
    orgId: string;
    orgName: string;
    role: string;
    memberCount: number;
    ownerCount: number;
  }> = {},
) => ({
  orgId: 'org-1',
  orgName: 'Northwind',
  role: 'OWNER',
  memberCount: 1,
  ownerCount: 1,
  ...partial,
});

describe('account deletion rules', () => {
  it('blocks the only owner of a studio that still has other members', () => {
    expect(
      blockingStudio([
        studio({ memberCount: 3, ownerCount: 1 }),
        studio({ orgId: 'org-2', orgName: 'Empty', memberCount: 1, ownerCount: 1 }),
      ]),
    ).toEqual({ orgId: 'org-1', orgName: 'Northwind' });
  });

  it('allows deletion when another owner remains, or the person is the only member', () => {
    expect(blockingStudio([studio({ memberCount: 4, ownerCount: 2 })])).toBeNull();
    expect(
      blockingStudio([studio({ role: 'DEVELOPER', memberCount: 4, ownerCount: 1 })]),
    ).toBeNull();
    expect(blockingStudio([studio({ memberCount: 1, ownerCount: 1 })])).toBeNull();
  });

  it('closes only studios where nobody else remains', () => {
    expect(
      studiosToClose([
        studio({ memberCount: 1 }),
        studio({ orgId: 'org-2', memberCount: 2, ownerCount: 2 }),
      ]),
    ).toEqual(['org-1']);
  });

  it('requires the password when one is set, otherwise a session from the last 15 minutes', () => {
    expect(
      deletionCredentialOk({ hasPassword: true, passwordOk: true, sessionAgeMs: 86_400_000 }),
    ).toEqual({
      ok: true,
    });
    expect(deletionCredentialOk({ hasPassword: true, passwordOk: false, sessionAgeMs: 0 })).toEqual(
      {
        ok: false,
        reason: 'password',
      },
    );
    expect(
      deletionCredentialOk({
        hasPassword: false,
        passwordOk: false,
        sessionAgeMs: RECENT_SIGN_IN_MS,
      }),
    ).toEqual({ ok: true });
    expect(
      deletionCredentialOk({
        hasPassword: false,
        passwordOk: false,
        sessionAgeMs: RECENT_SIGN_IN_MS + 1,
      }),
    ).toEqual({ ok: false, reason: 'recent_sign_in' });
  });

  it('builds an email that cannot collide with a real address', () => {
    const email = tombstoneEmail('018f1b7e-7a3e-7c2a-8b1a-6c0e9a1b2c3d');
    expect(email).toContain('018f1b7e-7a3e-7c2a-8b1a-6c0e9a1b2c3d');
    expect(email.endsWith('@users.invalid')).toBe(true);
  });
});
