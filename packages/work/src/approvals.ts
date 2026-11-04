import { TaskDraftPayloadSchema, type TaskDraftKindDto } from '@luaflow/contracts';
import { needsHumanApproval, type Action } from '@luaflow/policy';

/** Deciding on any proposal is itself an approval: human-only, through `authorize()`. */
export const DECIDE_ACTION: Action = 'agent.approval.decide.development';

/** What approving a proposal would do, as policy actions, without the decision itself. */
export function draftEffects(kind: TaskDraftKindDto, payload: unknown): Action[] {
  const actions: Action[] = ['task.write'];
  if (kind === 'RELEASE_PLAN') {
    actions.push('release.manage');
    // A game update with a lead-up event creates that event as well.
    if (hasPreUpdateEvent(payload)) actions.push('liveops.manage');
  } else if (kind === 'EVENT_PLAN') {
    actions.push('liveops.manage');
  }
  return actions;
}

/** Every action a person needs to approve or reject a proposal. */
export function draftActions(kind: TaskDraftKindDto, payload: unknown): Action[] {
  return [DECIDE_ACTION, ...draftEffects(kind, payload)];
}

/** "approval" when approving would touch a live game, money, player data or publishing. */
export function draftRisk(kind: TaskDraftKindDto, payload: unknown): 'write' | 'approval' {
  return draftEffects(kind, payload).some(needsHumanApproval) ? 'approval' : 'write';
}

/**
 * Whether a member's "always allow" may accept this proposal for them. Never for anything the
 * policy keeps behind a person's explicit approval.
 */
export function mayAutoAccept(kind: TaskDraftKindDto, payload: unknown): boolean {
  return draftRisk(kind, payload) === 'write';
}

export function hasPreUpdateEvent(payload: unknown): boolean {
  const parsed = TaskDraftPayloadSchema.safeParse(payload);
  return (
    parsed.success &&
    parsed.data.kind === 'RELEASE_PLAN' &&
    parsed.data.plan.update?.preUpdateEvent !== undefined
  );
}
