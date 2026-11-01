import { describe, expect, it } from 'vitest';
import { ACTIONS, type Action } from './actions.js';
import { authorize, type Actor } from './authorize.js';
import { needsHumanApproval, riskOf, runsWithoutApproval } from './risk.js';

const agent: Actor = { type: 'agent', agentRunId: 'run-1', onBehalfOfUserId: 'alice' };
const system: Actor = { type: 'system', reason: 'sweep' };
const alice: Actor = { type: 'user', userId: 'alice' };

/** The former hard-coded human-only list: each must still need a person. */
const HUMAN_ONLY: readonly Action[] = [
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
];

describe('action risk', () => {
  it('classifies every action', () => {
    for (const action of ACTIONS) {
      expect(['read', 'write', 'approval']).toContain(riskOf(action));
    }
  });

  it('keeps every human-only action behind a person', () => {
    for (const action of HUMAN_ONLY) expect(needsHumanApproval(action)).toBe(true);
  });

  it('lets only reads run without approval', () => {
    for (const action of ACTIONS) {
      expect(runsWithoutApproval(action)).toBe(riskOf(action) === 'read');
      if (runsWithoutApproval(action)) expect(action).toMatch(/\.(read|list)$/);
    }
  });

  it('puts live games, money, player data and publishing behind approval', () => {
    for (const action of [
      'experiment.launch',
      'remote_config.publish',
      'billing.manage',
      'funding.manage',
      'campaign.manage',
      'analytics.sdk.manage',
      'connection.create',
      'studio.connect',
    ] as const) {
      expect(riskOf(action)).toBe('approval');
    }
  });
});

describe('authorize: approval-required actions', () => {
  it('denies agents and system actors every approval action, whatever the role', () => {
    for (const action of ACTIONS.filter(needsHumanApproval)) {
      for (const actor of [agent, system]) {
        expect(authorize({ actor, role: 'OWNER', action })).toEqual({
          allow: false,
          reason: 'actor_not_human',
        });
      }
    }
  });

  it('lets an agent read and write within its member role', () => {
    for (const action of ['task.read', 'analytics.read', 'task.write'] as const) {
      expect(authorize({ actor: agent, role: 'DEVELOPER', action }).allow).toBe(true);
    }
    expect(authorize({ actor: agent, role: 'VIEWER', action: 'task.write' })).toEqual({
      allow: false,
      reason: 'role_insufficient',
    });
  });

  it('still lets a person with the role decide', () => {
    expect(
      authorize({ actor: alice, role: 'DEVELOPER', action: 'agent.approval.decide.development' })
        .allow,
    ).toBe(true);
    expect(authorize({ actor: alice, role: 'OWNER', action: 'remote_config.publish' }).allow).toBe(
      true,
    );
  });
});
