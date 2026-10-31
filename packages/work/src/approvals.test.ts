import { authorize, needsHumanApproval } from '@luaflow/policy';
import { describe, expect, it } from 'vitest';
import { DECIDE_ACTION, draftActions, draftRisk, mayAutoAccept } from './approvals.js';

const updateWithEvent = {
  kind: 'RELEASE_PLAN',
  plan: {
    name: 'Winter update',
    tasks: [],
    update: {
      releaseAt: '2026-12-01T17:00:00Z',
      timingReason: 'Measured weekly peak',
      preUpdateEvent: {
        name: 'Snow week',
        startsAt: '2026-11-24T17:00:00Z',
        endsAt: '2026-11-30T17:00:00Z',
      },
    },
  },
};

describe('proposal approvals', () => {
  it('always needs the human-only decision action', () => {
    expect(needsHumanApproval(DECIDE_ACTION)).toBe(true);
    for (const kind of [
      'TASK',
      'TASK_UPDATE',
      'RELEASE_PLAN',
      'EVENT_PLAN',
      'WORK_PLAN',
    ] as const) {
      expect(draftActions(kind, null)[0]).toBe(DECIDE_ACTION);
      expect(
        authorize({
          actor: { type: 'agent', agentRunId: 'run-1', onBehalfOfUserId: 'alice' },
          role: 'OWNER',
          action: draftActions(kind, null)[0]!,
        }),
      ).toEqual({ allow: false, reason: 'actor_not_human' });
    }
  });

  it('lists what approving would do', () => {
    expect(draftActions('TASK', null)).toEqual([DECIDE_ACTION, 'task.write']);
    expect(draftActions('EVENT_PLAN', null)).toEqual([
      DECIDE_ACTION,
      'task.write',
      'liveops.manage',
    ]);
    expect(draftActions('RELEASE_PLAN', null)).toEqual([
      DECIDE_ACTION,
      'task.write',
      'release.manage',
    ]);
    expect(draftActions('RELEASE_PLAN', updateWithEvent)).toEqual([
      DECIDE_ACTION,
      'task.write',
      'release.manage',
      'liveops.manage',
    ]);
  });

  it('only lets "always allow" accept proposals that change shipLua records', () => {
    for (const kind of [
      'TASK',
      'TASK_UPDATE',
      'RELEASE_PLAN',
      'EVENT_PLAN',
      'WORK_PLAN',
    ] as const) {
      expect(draftRisk(kind, null)).toBe('write');
      expect(mayAutoAccept(kind, null)).toBe(true);
    }
    expect(mayAutoAccept('RELEASE_PLAN', updateWithEvent)).toBe(true);
  });
});
