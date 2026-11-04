import type { Action } from './actions.js';

/**
 * What an action can touch, which decides what an agent may do on its own:
 * - `read`: looks only. Agents run these by themselves.
 * - `write`: changes shipLua's own records (tasks, notes, plans, drafts). Agents only do this
 *   through their fixed tools, and anything that becomes real work is a proposal a person accepts.
 * - `approval`: touches a live game, money, player data, publishing, people or access. Only a
 *   person may do it; `authorize()` denies every agent and system actor.
 *
 * shipLua releases and LiveOps events are plans inside shipLua (nothing is published to Roblox
 * from them), so managing them is `write`. Keep in sync with docs/architecture/04 §2.
 */
export type ActionRisk = 'read' | 'write' | 'approval';

const ACTION_RISK = {
  'org.read': 'read',
  'org.update': 'approval',
  'org.delete': 'approval',
  'org.transfer_ownership': 'approval',
  'member.list': 'read',
  'member.invite': 'approval',
  'member.remove': 'approval',
  'member.change_role': 'approval',
  'member.leave': 'approval',
  'member.games': 'approval',
  'audit_log.read': 'read',
  'logs.read': 'read',
  'project.read': 'read',
  // Counts toward the paid game allowance.
  'project.create': 'approval',
  'project.archive': 'approval',
  'project.notes': 'write',
  'connection.read': 'read',
  'connection.create': 'approval',
  'connection.revoke': 'approval',
  'analytics.read': 'read',
  'finding.read': 'read',
  'finding.transition': 'write',
  'audit.run': 'write',
  // Sends scripts to an outside AI provider.
  'audit.ai_review': 'approval',
  'audit.schedule': 'write',
  'recommendation.decide': 'write',
  'agent.read': 'read',
  // Schedules spend the studio's AI budget.
  'agent.manage': 'approval',
  // Bounded by plan slots, read-only tools and a per-Agent daily credit cap.
  'agent.team.spawn': 'write',
  'agent.board.write': 'write',
  'agent.run.create': 'write',
  'agent.approval.decide.development': 'approval',
  'agent.approval.decide.production': 'approval',
  'billing.read': 'read',
  'billing.manage': 'approval',
  'game_profile.update': 'write',
  'feedback.read': 'read',
  'feedback.write': 'write',
  'assistant.read': 'read',
  'assistant.run': 'write',
  'assistant.configure': 'approval',
  'health.refresh': 'write',
  'studio.read': 'read',
  // The Studio plugin can edit the open place.
  'studio.connect': 'approval',
  'studio.manage': 'approval',
  'task.read': 'read',
  'task.write': 'write',
  'task.delete': 'write',
  'task.comment': 'write',
  'release.read': 'read',
  'release.manage': 'write',
  'liveops.read': 'read',
  'liveops.manage': 'write',
  'campaign.manage': 'approval',
  'funding.read': 'read',
  'funding.manage': 'approval',
  'analytics.webhook.manage': 'approval',
  'analytics.sdk.manage': 'approval',
  'analytics.save': 'write',
  'segment.manage': 'write',
  'experiment.manage': 'write',
  'experiment.launch': 'approval',
  'remote_config.publish': 'approval',
  'market.watch': 'write',
} as const satisfies Record<Action, ActionRisk>;

export function riskOf(action: Action): ActionRisk {
  return ACTION_RISK[action];
}

/** Read-only: an agent may run it without asking anyone. */
export function runsWithoutApproval(action: Action): boolean {
  return ACTION_RISK[action] === 'read';
}

/** Only a person may do it; an agent can at most propose it and wait. */
export function needsHumanApproval(action: Action): boolean {
  return ACTION_RISK[action] === 'approval';
}
