import type { PlaybookTopicId } from './topics.js';

/**
 * What a game is like. Answers decide which playbook ideas fit: a game without random items gets
 * no pity advice, a solo obby gets no clan advice.
 */
export const GAME_TRAITS = [
  {
    id: 'random-items',
    question: 'Does the game have random rewards, like eggs, crates, spins or rolls?',
  },
  { id: 'multiplayer', question: 'Do players see or play with each other in the same server?' },
  { id: 'sells-items', question: 'Does the game sell game passes or developer products?' },
  {
    id: 'long-progression',
    question: 'Is there progression that lasts days or weeks (levels, rebirths, collections)?',
  },
] as const;
export type GameTraitId = (typeof GAME_TRAITS)[number]['id'];

/** One thing a game either has or is missing, with the playbook idea behind it. */
export interface PlaybookCheckItem {
  id: string;
  topic: PlaybookTopicId;
  /** Phrased so "yes" means the game has it. */
  question: string;
  /** The playbook entry that explains it. */
  entry: string;
  /** Only relevant when the game has this trait. */
  needs?: GameTraitId;
}

export const PLAYBOOK_CHECKLIST: readonly PlaybookCheckItem[] = [
  {
    id: 'instant-spawn',
    topic: 'first-minute',
    question: 'New players spawn straight into the world, with no unskippable intro?',
    entry: 'day1-killers',
  },
  {
    id: 'core-verb-10s',
    topic: 'first-minute',
    question: 'New players do the core action within about 10 seconds?',
    entry: 'first-sixty-seconds',
  },
  {
    id: 'first-reward-30s',
    topic: 'first-minute',
    question: 'The first reward lands within 30 seconds, before any shop prompt?',
    entry: 'reciprocity',
  },
  {
    id: 'unfinished-goal',
    topic: 'first-minute',
    question: 'A goal is started for the player early, with progress already shown?',
    entry: 'endowed-progress',
  },
  {
    id: 'teach-by-doing',
    topic: 'first-minute',
    question: 'The tutorial teaches by layout and doing, not walls of text?',
    entry: 'cognitive-load',
  },
  {
    id: 'next-milestone',
    topic: 'rewards',
    question: 'The next milestone is always visible and looks close?',
    entry: 'goal-gradient',
  },
  {
    id: 'offline-timer',
    topic: 'rewards',
    question: 'Something grows, crafts or hatches while the player is away, with an exact timer?',
    entry: 'appointments',
    needs: 'long-progression',
  },
  {
    id: 'daily-forgiving',
    topic: 'rewards',
    question: 'There is a daily reward or streak that forgives one missed day?',
    entry: 'forgiving-streaks',
  },
  {
    id: 'collection',
    topic: 'rewards',
    question: 'There is a collection or set to complete?',
    entry: 'rarity-tiers',
    needs: 'long-progression',
  },
  {
    id: 'weekly-updates',
    topic: 'rewards',
    question: 'The game updates on a steady rhythm (for example weekly) with a teaser first?',
    entry: 'update-cadence',
  },
  {
    id: 'limited-items',
    topic: 'rewards',
    question: 'Some items or events rotate out and do not come back?',
    entry: 'rotation-scarcity',
  },
  {
    id: 'visible-status',
    topic: 'social',
    question: 'Rare items and achievements are visible to other players?',
    entry: 'audience-effects',
    needs: 'multiplayer',
  },
  {
    id: 'shared-goal',
    topic: 'social',
    question: 'There is a group, clan or shared goal players can contribute to?',
    entry: 'solo-vs-social',
    needs: 'multiplayer',
  },
  {
    id: 'starter-offer',
    topic: 'monetization',
    question: 'There is a cheap first purchase, around 49 to 99 Robux?',
    entry: 'first-purchase',
    needs: 'sells-items',
  },
  {
    id: 'price-ladder',
    topic: 'monetization',
    question: 'Passes cover starter, convenience, luck or power, and identity price bands?',
    entry: 'pass-ladder',
    needs: 'sells-items',
  },
  {
    id: 'no-raw-victory',
    topic: 'monetization',
    question: 'Nothing for sale simply wins the game; purchases sell time, luck, looks or access?',
    entry: 'pass-ladder',
    needs: 'sells-items',
  },
  {
    id: 'odds-shown',
    topic: 'rng',
    question: 'Odds for every outcome are shown as numbers before any paid roll?',
    entry: 'paid-random-rules',
    needs: 'random-items',
  },
  {
    id: 'pity-counter',
    topic: 'rng',
    question: 'There is a pity system with a visible counter?',
    entry: 'pity-systems',
    needs: 'random-items',
  },
  {
    id: 'policy-gate',
    topic: 'rng',
    question: 'Paid random items and trading are gated with PolicyService for ineligible players?',
    entry: 'paid-random-rules',
    needs: 'random-items',
  },
  {
    id: 'discord-reward',
    topic: 'community',
    question: 'Joining the community (Discord or group) gives an in-game reward?',
    entry: 'discord',
  },
  {
    id: 'shareable-moments',
    topic: 'community',
    question: 'The game has rare or dramatic moments players want to clip and share?',
    entry: 'share-loop',
  },
];

export const checklistItem = (id: string): PlaybookCheckItem | undefined =>
  PLAYBOOK_CHECKLIST.find((item) => item.id === id);

/** Every answerable id: traits first, then checklist items. */
export const PLAYBOOK_ANSWER_IDS = [
  ...GAME_TRAITS.map((trait) => trait.id),
  ...PLAYBOOK_CHECKLIST.map((item) => item.id),
] as const;
