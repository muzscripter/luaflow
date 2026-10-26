import { describe, expect, it } from 'vitest';
import { ACTIONS, type Action } from './actions.js';
import { authorize, type Actor } from './authorize.js';
import { ORG_ROLES, type OrgRole } from './roles.js';

const alice: Actor = { type: 'user', userId: 'alice' };
const agent: Actor = { type: 'agent', agentRunId: 'run-1', onBehalfOfUserId: 'alice' };

const target = (role: OrgRole, ownerCount = 2, userId = 'bob') => ({ userId, role, ownerCount });

describe('authorize: role matrix', () => {
  it('denies non-members for every action', () => {
    for (const action of ACTIONS) {
      expect(authorize({ actor: alice, role: null, action })).toEqual({
        allow: false,
        reason: 'not_member',
      });
    }
  });

  it('denies unknown actions', () => {
    expect(authorize({ actor: alice, role: 'OWNER', action: 'org.nuke' as Action })).toEqual({
      allow: false,
      reason: 'unknown_action',
    });
  });

  it.each([
    ['VIEWER', 'org.read', true],
    ['VIEWER', 'org.update', false],
    ['VIEWER', 'audit_log.read', false],
    ['ANALYST', 'recommendation.decide', true],
    ['DEVELOPER', 'recommendation.decide', false],
    ['DEVELOPER', 'audit.run', true],
    ['DEVELOPER', 'connection.create', false],
    ['ADMIN', 'connection.create', true],
    ['ADMIN', 'org.delete', false],
    ['ADMIN', 'billing.manage', false],
    ['OWNER', 'billing.manage', true],
  ] as const)('%s → %s = %s', (role, action, expected) => {
    expect(authorize({ actor: alice, role, action }).allow).toBe(expected);
  });

  it('gives OWNER every action that needs no target', () => {
    const targetless = ACTIONS.filter((a) => !a.startsWith('member.') || a === 'member.list');
    for (const action of targetless) {
      expect(authorize({ actor: alice, role: 'OWNER', action }).allow).toBe(true);
    }
  });
});

describe('authorize: role changes', () => {
  it('lets an owner promote to owner', () => {
    expect(
      authorize({
        actor: alice,
        role: 'OWNER',
        action: 'member.change_role',
        target: target('ADMIN'),
        grantedRole: 'OWNER',
      }),
    ).toEqual({ allow: true });
  });

  it('prevents admins from granting or touching OWNER', () => {
    expect(
      authorize({
        actor: alice,
        role: 'ADMIN',
        action: 'member.change_role',
        target: target('VIEWER'),
        grantedRole: 'OWNER',
      }),
    ).toEqual({ allow: false, reason: 'owner_target_requires_owner' });
    expect(
      authorize({
        actor: alice,
        role: 'ADMIN',
        action: 'member.change_role',
        target: target('OWNER'),
        grantedRole: 'VIEWER',
      }),
    ).toEqual({ allow: false, reason: 'owner_target_requires_owner' });
  });

  it('lets an admin change non-owner roles up to admin', () => {
    expect(
      authorize({
        actor: alice,
        role: 'ADMIN',
        action: 'member.change_role',
        target: target('VIEWER'),
        grantedRole: 'ADMIN',
      }),
    ).toEqual({ allow: true });
  });

  it('forbids changing your own role', () => {
    expect(
      authorize({
        actor: alice,
        role: 'OWNER',
        action: 'member.change_role',
        target: target('OWNER', 2, 'alice'),
        grantedRole: 'VIEWER',
      }),
    ).toEqual({ allow: false, reason: 'self_role_change' });
  });

  it('protects the last owner', () => {
    expect(
      authorize({
        actor: alice,
        role: 'OWNER',
        action: 'member.change_role',
        target: target('OWNER', 1),
        grantedRole: 'ADMIN',
      }),
    ).toEqual({ allow: false, reason: 'last_owner' });
  });

  it('requires a target', () => {
    expect(authorize({ actor: alice, role: 'OWNER', action: 'member.change_role' })).toEqual({
      allow: false,
      reason: 'target_required',
    });
  });
});

describe('authorize: removal and leaving', () => {
  it('protects the last owner from removal and leaving', () => {
    expect(
      authorize({
        actor: alice,
        role: 'OWNER',
        action: 'member.remove',
        target: target('OWNER', 1),
      }).allow,
    ).toBe(false);
    expect(
      authorize({
        actor: alice,
        role: 'OWNER',
        action: 'member.leave',
        target: target('OWNER', 1, 'alice'),
      }),
    ).toEqual({ allow: false, reason: 'last_owner' });
  });

  it('prevents admins removing owners', () => {
    expect(
      authorize({
        actor: alice,
        role: 'ADMIN',
        action: 'member.remove',
        target: target('OWNER', 3),
      }),
    ).toEqual({
      allow: false,
      reason: 'owner_target_requires_owner',
    });
  });

  it('lets anyone leave unless last owner', () => {
    for (const role of ORG_ROLES) {
      expect(
        authorize({ actor: alice, role, action: 'member.leave', target: target(role, 2, 'alice') })
          .allow,
      ).toBe(true);
    }
  });
});

describe('authorize: invitations', () => {
  it('blocks admins inviting owners', () => {
    expect(
      authorize({ actor: alice, role: 'ADMIN', action: 'member.invite', grantedRole: 'OWNER' })
        .allow,
    ).toBe(false);
    expect(
      authorize({ actor: alice, role: 'OWNER', action: 'member.invite', grantedRole: 'OWNER' })
        .allow,
    ).toBe(true);
  });
});

describe('authorize: non-human actors', () => {
  it('never lets an agent decide approvals or manage members', () => {
    for (const action of [
      'agent.approval.decide.development',
      'agent.approval.decide.production',
      'member.change_role',
      'member.invite',
      'connection.create',
    ] as const) {
      expect(
        authorize({
          actor: agent,
          role: 'OWNER',
          action,
          grantedRole: 'VIEWER',
          target: target('VIEWER'),
        }),
      ).toEqual({
        allow: false,
        reason: 'actor_not_human',
      });
    }
  });

  it('forbids self-approval of production actions', () => {
    expect(
      authorize({
        actor: alice,
        role: 'OWNER',
        action: 'agent.approval.decide.production',
        requestedByUserId: 'alice',
      }),
    ).toEqual({ allow: false, reason: 'self_approval' });
    expect(
      authorize({
        actor: alice,
        role: 'OWNER',
        action: 'agent.approval.decide.production',
        requestedByUserId: 'bob',
      }),
    ).toEqual({ allow: true });
  });
});
