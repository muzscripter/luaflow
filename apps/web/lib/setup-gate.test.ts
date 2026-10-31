import type { AuthResponse } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { setupGateFor } from './setup-gate';

function me(overrides: Partial<AuthResponse> = {}, emailVerified = false): AuthResponse {
  return {
    user: {
      id: '01a18662-4492-748b-b2c0-3f6e432da4ad',
      email: 'owner@example.com',
      displayName: 'Owner',
      username: null,
      emailVerified,
      createdAt: '2026-10-29T00:00:00.000Z',
      jobRole: null,
      startWith: null,
      productNews: false,
      onboarded: true,
      aiImprovementOptIn: false,
    },
    csrfToken: 'csrf',
    mfaEnabled: false,
    privilegedMfaRequired: true,
    privilegedMfaEnforced: true,
    ...overrides,
  };
}

describe('setupGateFor', () => {
  it('blocks an owner or admin without two-step when the server enforces it', () => {
    expect(setupGateFor(me(), 'OWNER')).toEqual({
      blocked: true,
      needsMfa: true,
      needsEmail: true,
    });
    expect(setupGateFor(me({}, true), 'ADMIN')).toEqual({
      blocked: true,
      needsMfa: true,
      needsEmail: false,
    });
  });

  it('stays open for other roles, enrolled accounts and servers without the rule', () => {
    expect(setupGateFor(me(), 'DEVELOPER').blocked).toBe(false);
    expect(setupGateFor(me({ mfaEnabled: true }), 'OWNER').blocked).toBe(false);
    expect(setupGateFor(me({ privilegedMfaEnforced: false }), 'OWNER').blocked).toBe(false);
    // An older API without the field: never guess a block.
    expect(setupGateFor(me({ privilegedMfaEnforced: undefined }), 'OWNER').blocked).toBe(false);
    expect(setupGateFor(null, 'OWNER').blocked).toBe(false);
  });
});
