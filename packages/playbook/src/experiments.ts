import type { ExperimentMetric } from '@luaflow/contracts';
import type { PlaybookCheck } from './check.js';
import { playbookEntry, playbookRef } from './entries.js';

/** How one playbook idea becomes an A/B test the game can run through a remote config. */
export interface ExperimentTemplate {
  /** The playbook entry it tests. */
  entry: string;
  /** Suggested remote config key the game reads. */
  key: string;
  /** What the test variant changes, against today's game as control. */
  change: string;
  primaryMetric: ExperimentMetric;
  guardrailMetrics: ExperimentMetric[];
  /** A relative change worth detecting for this kind of idea. */
  plannedMde: number;
  /** A caution specific to this test, when there is one. */
  note?: string;
}

const RETENTION_GUARDS: ExperimentMetric[] = ['error_rate', 'sessions_per_user'];
const MONEY_GUARDS: ExperimentMetric[] = ['d1_retention', 'error_rate'];

/**
 * Only ideas a game can switch per player with a remote config, judged on a metric the ShipLua
 * SDK measures. Community and long-term ideas (Discord, clips, update rhythm) are not A/B tests.
 */
export const EXPERIMENT_TEMPLATES: readonly ExperimentTemplate[] = [
  {
    entry: 'first-sixty-seconds',
    key: 'FirstMinuteFlow',
    change:
      'Get new players to the core action faster: cut or shorten the slowest step before the first reward.',
    primaryMetric: 'd1_retention',
    guardrailMetrics: RETENTION_GUARDS,
    plannedMde: 0.1,
  },
  {
    entry: 'endowed-progress',
    key: 'StartingProgress',
    change: 'Start the first goal or progress bar partly filled instead of at zero.',
    primaryMetric: 'd1_retention',
    guardrailMetrics: RETENTION_GUARDS,
    plannedMde: 0.1,
  },
  {
    entry: 'zeigarnik',
    key: 'UnfinishedGoalOnLeave',
    change:
      'Show a visible, nearly finished goal when a session ends, so there is a reason to come back.',
    primaryMetric: 'd1_retention',
    guardrailMetrics: RETENTION_GUARDS,
    plannedMde: 0.1,
  },
  {
    entry: 'cognitive-load',
    key: 'SimpleFirstHud',
    change: 'Hide most HUD buttons in the first session and reveal them as they become useful.',
    primaryMetric: 'd1_retention',
    guardrailMetrics: RETENTION_GUARDS,
    plannedMde: 0.1,
  },
  {
    entry: 'isolation-effect',
    key: 'HighlightNextStep',
    change: 'Make only the next step glow; dim the other buttons.',
    primaryMetric: 'd1_retention',
    guardrailMetrics: RETENTION_GUARDS,
    plannedMde: 0.1,
  },
  {
    entry: 'reciprocity',
    key: 'WelcomeGift',
    change: 'Give a free item or boost in the first thirty seconds, before any shop prompt.',
    primaryMetric: 'd1_retention',
    guardrailMetrics: ['payer_conversion', 'error_rate'],
    plannedMde: 0.1,
  },
  {
    entry: 'peak-end',
    key: 'SessionEndReward',
    change:
      'End the first session on a high point: a reward or a short recap of what the player got.',
    primaryMetric: 'd1_retention',
    guardrailMetrics: RETENTION_GUARDS,
    plannedMde: 0.1,
  },
  {
    entry: 'reward-schedules',
    key: 'RewardVariety',
    change: 'Mix occasional surprise rewards into the fixed ones in the core loop.',
    primaryMetric: 'playtime_per_user',
    guardrailMetrics: ['d1_retention', 'error_rate'],
    plannedMde: 0.1,
  },
  {
    entry: 'goal-gradient',
    key: 'GoalSpacing',
    change: 'Space early goals closer together so the next one always feels near.',
    primaryMetric: 'sessions_per_user',
    guardrailMetrics: ['d1_retention', 'error_rate'],
    plannedMde: 0.1,
  },
  {
    entry: 'appointments',
    key: 'ComeBackTimer',
    change:
      'Add a timer the player can come back for (a crop, a chest, a daily task) with a fair window.',
    primaryMetric: 'd7_retention',
    guardrailMetrics: ['d1_retention', 'error_rate'],
    plannedMde: 0.15,
  },
  {
    entry: 'forgiving-streaks',
    key: 'ForgivingStreak',
    change: 'Let a daily streak survive one missed day instead of resetting to zero.',
    primaryMetric: 'd7_retention',
    guardrailMetrics: ['d1_retention', 'error_rate'],
    plannedMde: 0.15,
  },
  {
    entry: 'first-purchase',
    key: 'StarterOffer',
    change: 'Offer a cheap, clearly good starter item as the first thing in the shop.',
    primaryMetric: 'payer_conversion',
    guardrailMetrics: [...MONEY_GUARDS, 'revenue_per_user'],
    plannedMde: 0.2,
    note: 'Each price needs its own developer product or game pass, because a Roblox price is the same for every player.',
  },
  {
    entry: 'shop-shape',
    key: 'ShopLayout',
    change: 'Reorder the shop so a cheap entry item and one clear best-value item lead.',
    primaryMetric: 'payer_conversion',
    guardrailMetrics: [...MONEY_GUARDS, 'revenue_per_user'],
    plannedMde: 0.2,
  },
  {
    entry: 'charm-pricing',
    key: 'PricePoints',
    change: 'Try a different price point for one item (for example 99 instead of 100 Robux).',
    primaryMetric: 'revenue_per_user',
    guardrailMetrics: ['payer_conversion', ...MONEY_GUARDS],
    plannedMde: 0.2,
    note: 'Each price needs its own developer product, because a Roblox price is the same for every player. Robux per player is noisy, so this needs many players.',
  },
  {
    entry: 'pass-ladder',
    key: 'PassLadder',
    change: 'Show game passes as a clear ladder from cheap to premium instead of a flat list.',
    primaryMetric: 'revenue_per_user',
    guardrailMetrics: ['payer_conversion', ...MONEY_GUARDS],
    plannedMde: 0.2,
    note: 'Robux per player is noisy, so this needs many players.',
  },
  {
    entry: 'pity-systems',
    key: 'PityCounter',
    change: 'Show a visible pity counter so a rare item is guaranteed after a set number of opens.',
    primaryMetric: 'd7_retention',
    guardrailMetrics: ['revenue_per_user', 'd1_retention'],
    plannedMde: 0.15,
    note: 'Judge it on players coming back, not on spending: many players are children.',
  },
];

export const experimentTemplate = (entry: string) =>
  EXPERIMENT_TEMPLATES.find((template) => template.entry === entry);

export interface ExperimentIdea extends ExperimentTemplate {
  ref: string;
  title: string;
  /** Why the check picked the idea for this game. */
  because: string;
}

/**
 * Turns the game's playbook check into testable ideas. Only ideas the check already found to fit
 * the game (and not ruled out by the team) come through, in the check's order.
 */
export function experimentIdeas(
  check: { ideas: readonly Pick<PlaybookCheck['ideas'][number], 'entry' | 'title' | 'because'>[] },
  limit = 3,
): ExperimentIdea[] {
  const ideas: ExperimentIdea[] = [];
  for (const idea of check.ideas) {
    const template = experimentTemplate(idea.entry);
    if (!template) continue;
    ideas.push({
      ...template,
      ref: playbookRef(idea.entry),
      title: playbookEntry(idea.entry)?.title ?? idea.title,
      because: idea.because,
    });
    if (ideas.length >= limit) break;
  }
  return ideas;
}
