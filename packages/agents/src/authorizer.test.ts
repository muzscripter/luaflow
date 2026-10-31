import type { MembershipContext } from '@luaflow/orgs';
import { ACTIONS, authorize, needsHumanApproval } from '@luaflow/policy';
import { describe, expect, it } from 'vitest';
import { PolicyAuthorizer } from './authorizer.js';

const member = (role: string) =>
  ({ org: { id: 'org' }, membership: { userId: 'alice', role } }) as unknown as MembershipContext;

/**
 * Scheduled and background jobs in the worker act for the member who set them up, through
 * PolicyAuthorizer. Approval-class actions such as `audit.ai_review` must still work there: only
 * agent and system actors get `actor_not_human`.
 */
describe('PolicyAuthorizer for scheduled jobs', () => {
  const policy = new PolicyAuthorizer();

  it('allows audit.ai_review and audit.schedule for a member whose role has them', async () => {
    expect(needsHumanApproval('audit.ai_review')).toBe(true);
    for (const action of ['audit.ai_review', 'audit.schedule'] as const) {
      await expect(policy.assertAllowed(member('DEVELOPER'), action)).resolves.toBeUndefined();
    }
  });

  it('still refuses a role without them, as a role decision', async () => {
    await expect(policy.assertAllowed(member('VIEWER'), 'audit.ai_review')).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('never answers actor_not_human, because it acts as the member', () => {
    for (const action of ACTIONS.filter(needsHumanApproval)) {
      const decision = authorize({
        actor: { type: 'user', userId: 'alice' },
        role: 'OWNER',
        action,
      });
      expect({ action, decision }).not.toEqual({
        action,
        decision: { allow: false, reason: 'actor_not_human' },
      });
    }
  });
});
