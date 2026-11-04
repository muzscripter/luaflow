import type { OrgRole } from './roles.js';

/**
 * Closed set of authorizable actions with the roles that may perform them.
 * Anything not listed here is denied. Keep in sync with docs/architecture/04 §2.
 */
const ACTION_ROLES = {
  'org.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  'org.update': ['OWNER', 'ADMIN'],
  'org.delete': ['OWNER'],
  'org.transfer_ownership': ['OWNER'],
  'member.list': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  'member.invite': ['OWNER', 'ADMIN'],
  'member.remove': ['OWNER', 'ADMIN'],
  'member.change_role': ['OWNER', 'ADMIN'],
  'member.leave': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  /** Limit a member to some games and pick which game teams they are on. */
  'member.games': ['OWNER', 'ADMIN'],
  'audit_log.read': ['OWNER', 'ADMIN'],
  /** Logs page: background jobs and connection problems. Messages are safe; no secrets. */
  'logs.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER'],
  'project.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  'project.create': ['OWNER', 'ADMIN'],
  'project.archive': ['OWNER', 'ADMIN'],
  /** Edit an experience's shared notes (goals, requirements, decisions). */
  'project.notes': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER'],
  'connection.read': ['OWNER', 'ADMIN', 'DEVELOPER'],
  'connection.create': ['OWNER', 'ADMIN'],
  'connection.revoke': ['OWNER', 'ADMIN'],
  'analytics.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  'finding.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  'finding.transition': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER'],
  'audit.run': ['OWNER', 'ADMIN', 'DEVELOPER'],
  /** Sends selected scripts to the AI provider; costs money, so not for analysts. */
  'audit.ai_review': ['OWNER', 'ADMIN', 'DEVELOPER'],
  'audit.schedule': ['OWNER', 'ADMIN', 'DEVELOPER'],
  'recommendation.decide': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'ANALYST'],
  'agent.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  /** Create, change, enable, disable or delete agents. Schedules spend AI budget, so not for developers. */
  'agent.manage': ['OWNER', 'ADMIN', 'PROJECT_MANAGER'],
  /**
   * A coordinator adds a starter-role Agent for one game with create_agent, inside the plan's
   * Agent slots: read tools only, at most daily, with its own daily credit cap. Acting for a
   * manager only, so it never grants more than that member could set up by hand.
   */
  'agent.team.spawn': ['OWNER', 'ADMIN', 'PROJECT_MANAGER'],
  /** Agents post findings and asks on a game's shared board. */
  'agent.board.write': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER'],
  /** Start a run now, or ask the studio a question. */
  'agent.run.create': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER'],
  'agent.approval.decide.development': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER'],
  'agent.approval.decide.production': ['OWNER', 'ADMIN'],
  /** See the plan, credit balances and AI usage. */
  'billing.read': ['OWNER', 'ADMIN'],
  'billing.manage': ['OWNER'],
  'game_profile.update': ['OWNER', 'ADMIN', 'DEVELOPER'],
  'feedback.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  'feedback.write': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST'],
  'assistant.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  'assistant.run': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST'],
  'assistant.configure': ['OWNER', 'ADMIN'],
  'health.refresh': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST'],
  'studio.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  'studio.connect': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST'],
  'studio.manage': ['OWNER', 'ADMIN'],
  'task.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  /** Create tasks and change their fields, status and dependencies. */
  'task.write': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER'],
  'task.delete': ['OWNER', 'ADMIN', 'PROJECT_MANAGER'],
  'task.comment': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST'],
  'release.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  /** Create, reschedule, ship or cancel releases. Dates are commitments, so not for developers. */
  'release.manage': ['OWNER', 'ADMIN', 'PROJECT_MANAGER'],
  'liveops.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  /** Create, reschedule, complete or cancel LiveOps events. Like releases, dates are commitments. */
  'liveops.manage': ['OWNER', 'ADMIN', 'PROJECT_MANAGER'],
  /** Plan advertising campaigns and record their spend and results by hand. */
  'campaign.manage': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'ANALYST'],
  /** Read experience funding budgets, spend, and revenue comparison. */
  'funding.read': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
  /** Allocate funding budgets and record spend for an experience (not payouts). */
  'funding.manage': ['OWNER', 'ADMIN', 'PROJECT_MANAGER'],
  /** Set or remove the signing secret for Roblox analytics alert webhooks. */
  'analytics.webhook.manage': ['OWNER', 'ADMIN'],
  /** Create or revoke SDK ingest keys and change analytics settings for an experience. */
  'analytics.sdk.manage': ['OWNER', 'ADMIN', 'DEVELOPER'],
  /** Save Explore queries, funnels and custom dashboards. */
  'analytics.save': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST'],
  'segment.manage': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'ANALYST'],
  /** Draft and edit experiments. Launching is separate. */
  'experiment.manage': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST'],
  /** Schedule, start, stop or decide an experiment: changes what live players get. */
  'experiment.launch': ['OWNER', 'ADMIN', 'PROJECT_MANAGER'],
  /** Publish remote config changes or roll them back: changes what live players get. */
  'remote_config.publish': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER'],
  /** Save Market games, keep lists and notes, and get alerts: a member's own data. */
  'market.watch': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'ANALYST', 'VIEWER'],
} as const satisfies Record<string, readonly OrgRole[]>;

export type Action = keyof typeof ACTION_ROLES;

export const ACTIONS: readonly Action[] = Object.freeze(Object.keys(ACTION_ROLES) as Action[]);

export function isAction(value: unknown): value is Action {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ACTION_ROLES, value);
}

export function rolesFor(action: Action): readonly OrgRole[] {
  return ACTION_ROLES[action];
}

/**
 * Whether a role is ever granted an action. For hiding controls in a UI only: the server
 * still decides with `authorize()`, which also checks targets and actor type.
 */
export function roleCan(role: OrgRole, action: Action): boolean {
  return rolesFor(action).includes(role);
}
