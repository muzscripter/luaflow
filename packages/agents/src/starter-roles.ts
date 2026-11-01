import {
  STARTER_ROLES,
  type AgentReadTool,
  type AgentScheduleDto,
  type BillingPlanId,
  type StarterRoleId,
} from '@luaflow/contracts';
import type { HostedModelAccess } from './model-access.js';

/** A starter role as a template: its brief, the tools it reads with and when it runs. */
export interface StarterRoleTemplate {
  id: StarterRoleId;
  name: string;
  role: string;
  instructions: string;
  reads: AgentReadTool[];
  schedule: AgentScheduleDto;
  /** Credits it may spend per UTC day (1 credit = 1 US cent of list cost). */
  dailyCreditCap: number;
}

const BASE_READS: AgentReadTool[] = [
  'get_project_context',
  'search_knowledge',
  'get_playbook_check',
];

const TEMPLATES: Record<StarterRoleId, Omit<StarterRoleTemplate, 'id' | 'name' | 'role'>> = {
  stats_analyst: {
    instructions:
      'Each day compare DAU, D1, revenue, crash rate and peak players with last week (get_period_summary, get_game_metrics) and with similar games (compare_similar_games). Post only what changed beyond normal day-to-day noise to the board as a FINDING, with the numbers. When nothing changed, say so in one line and post nothing. When the game has under ~100 new players a week, say the numbers are too thin to read and post one ASK for whoever owns setup: check the SDK and get a playtest.',
    reads: [
      ...BASE_READS,
      'get_game_metrics',
      'get_period_summary',
      'compare_similar_games',
      'list_anomalies',
      'get_release_impact',
      'get_sdk_status',
    ],
    schedule: 'DAILY',
    dailyCreditCap: 40,
  },
  structure_scout: {
    instructions:
      'Map what this game is: its genre, core loop and the systems it actually has (shop, codes, quests, pets, trading, leaderboards, progression...), from the last place scan (get_playbook_check suggestions), code review findings and the team notes. Suggest each confirmed system to game memory with remember (FACT, one line each, at most two per run) and post a FINDING listing systems the game does NOT have, so other Agents stop suggesting features that need them. If the place was never scanned, post one ASK: open the place in Studio with the shipLua plugin and press "Check this place".',
    reads: [
      ...BASE_READS,
      'list_findings',
      'get_playbook',
      'get_setup_help',
      'list_docs',
      'get_doc',
    ],
    schedule: 'WEEKLY',
    dailyCreditCap: 30,
  },
  retention: {
    instructions:
      'Watch D1/D7, returning players and the first-session funnel (get_retention, get_funnel, diagnose_game). Read the board first: build on the Stats analyst’s findings and the Structure scout’s list of systems. Suggest at most one change that fits a system this game already has, naming the exact place in the game it changes, and offer it as an A/B test idea (get_experiment_ideas). Post it as a FINDING. Never suggest a feature the game lacks.',
    reads: [
      ...BASE_READS,
      'get_retention',
      'get_funnel',
      'diagnose_game',
      'get_game_metrics',
      'get_player_feedback',
      'get_experiment_ideas',
      'list_experiments',
    ],
    schedule: 'DAILY',
    dailyCreditCap: 40,
  },
  monetization: {
    instructions:
      'Watch revenue, payers, payer conversion and ARPPU (get_period_summary, get_game_metrics), the product and pass list and the price ladder (get_playbook_check). Read the board first. Suggest at most one change that fits what the game already sells, naming the product or pass, and offer it as an A/B test idea. Post it as a FINDING. Never suggest mechanics that pressure players, many of them children, to spend.',
    reads: [
      ...BASE_READS,
      'get_period_summary',
      'get_game_metrics',
      'get_player_feedback',
      'get_experiment_ideas',
      'get_experiment_results',
      'list_experiments',
    ],
    schedule: 'DAILY',
    dailyCreditCap: 40,
  },
};

export function starterRole(id: StarterRoleId): StarterRoleTemplate {
  return { id, ...STARTER_ROLES[id], ...TEMPLATES[id] };
}

/**
 * Game Agents a plan may have (Brain is not counted). Free runs no hosted AI, so none; staff and
 * beta studios get the Pro amount. Override with `agentSlots` on AgentsService.
 */
export const DEFAULT_AGENT_SLOTS: Record<BillingPlanId, number> = {
  FREE: 0,
  CREATOR: 4,
  STUDIO: 12,
  STUDIO_PRO: 40,
};

export function agentSlotsFor(
  access: HostedModelAccess,
  slots: Partial<Record<BillingPlanId, number>> = {},
): number {
  const table = { ...DEFAULT_AGENT_SLOTS, ...slots };
  const own = table[access.plan] ?? 0;
  return access.unrestricted ? Math.max(own, table.CREATOR) : own;
}
