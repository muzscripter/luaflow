/**
 * The playbook's chapters. The guidance is ShipLua's own paraphrase of common Roblox design
 * practice, built from a community psychology playbook and general game design knowledge. It is
 * general advice, never a measurement of anyone's game.
 */
export const PLAYBOOK_TOPICS = [
  {
    id: 'metrics',
    title: 'Read your numbers',
    question: 'Which number is failing, and what moves it?',
    summary:
      'Four dashboards matter: acquisition, engagement, retention and monetization. Find the weakest one, then reach for the lever behind it instead of changing everything at once.',
  },
  {
    id: 'first-minute',
    title: 'The first minute',
    question: 'Do new players get a reason to come back tomorrow?',
    summary:
      'About half of new players never return for a second day. The first sixty seconds decide most of that: give first, keep it to one mechanic, and leave something unfinished.',
  },
  {
    id: 'rewards',
    title: 'Staying rewarding',
    question: 'What brings a player back on day seven and day thirty?',
    summary:
      'Layer reward schedules, keep the next goal in sight, and hand players a reason to return between sessions. Habits take weeks to form, so a steady update rhythm matters as much as the content.',
  },
  {
    id: 'social',
    title: 'Solo and multiplayer',
    question: 'Does your game use the fact that other people are watching?',
    summary:
      'An audience changes what things are worth. Solo play is safer for day 1; social play lifts session length, day 30 and spending, but empty servers can spiral.',
  },
  {
    id: 'monetization',
    title: 'Monetization',
    question: 'Is the first purchase easy, and does the shop sell the right things?',
    summary:
      'Few players ever pay, so the first purchase matters most. Build a price ladder that sells time, luck, expression and access, and never raw victory.',
  },
  {
    id: 'rng',
    title: 'RNG and pity',
    question: 'Do your crates feel fair, and do they follow the rules?',
    summary:
      'Variable rewards are the strongest schedule there is. Pity systems turn a losing streak into a countdown, and Roblox requires odds to be shown for paid random items.',
  },
  {
    id: 'community',
    title: 'Community',
    question: 'Do players have a place to share moments and a reason to?',
    summary:
      'Members churn far less than players. Your job is to create moments worth sharing and a place to share them; Discord, clips, creators and teasers do the rest.',
  },
  {
    id: 'order-of-work',
    title: 'Order of work',
    question: 'What should the team fix first?',
    summary:
      'Fix day 1, then build day 7, then add pricing, then grow the community. Each stage has a target: about 20% day 1, 8% day 7 and 3% day 30 as a first bar.',
  },
] as const;

export type PlaybookTopicId = (typeof PLAYBOOK_TOPICS)[number]['id'];
export type PlaybookTopic = (typeof PLAYBOOK_TOPICS)[number];

export const PLAYBOOK_TOPIC_IDS = PLAYBOOK_TOPICS.map((topic) => topic.id) as [
  PlaybookTopicId,
  ...PlaybookTopicId[],
];

export const playbookTopic = (id: string): PlaybookTopic | undefined =>
  PLAYBOOK_TOPICS.find((topic) => topic.id === id);

/** Said wherever the playbook is shown, so nobody mistakes it for data about their game. */
export const PLAYBOOK_NOTE =
  'General design guidance paraphrased by ShipLua from community practice, not data about your game and not Roblox policy. Test changes against your own numbers.';

/** The playbook should help earning feel good, never make stopping feel impossible. */
export const PLAYBOOK_ETHICS =
  'A large share of Roblox players are children. Use these ideas to make play and earning feel good, never to make stopping feel impossible, to pressure spending, or to hide odds or prices.';

/**
 * The playbook in brief, for the AI's system prompt, so it reasons with it on every answer
 * without a tool call. The tools give the details.
 */
export const PLAYBOOK_PRIMER = [
  'Roblox design knowledge you carry (general guidance, never data about this game):',
  '- Order of work: fix day 1, then day 7, then pricing, then community. First bars, as rules of thumb: about 20% day 1, 8% day 7, 3% day 30 (great is 30/15/7, excellent 40/20/10). Prefer Roblox benchmarks when you have them.',
  '- Day 1: spawn straight into play, the core action within 10 seconds, the first reward by 30 seconds, one mechanic, an unfinished goal with progress already shown, the next milestone in sight. Day 1 killers: unskippable intros, a shop or like-request before any gift, walls of text, a long walk to the fun, lag or crashes on join.',
  '- Day 7 and session length: layer reward schedules (per action, random drops, timers, surprise events), keep the next goal nearly reached, collections and sets, offline timers with exact countdowns, daily rewards that forgive one missed day.',
  '- Day 30: a steady weekly update rhythm with teasers, items that rotate out, things players built, shared or clan goals, a community with a reason to stay.',
  '- Multiplayer: visible status and rare items sell themselves; social games hold longer and earn more but suffer when servers look empty. Solo games need choice, quick cheap failure, and a sense others exist.',
  '- Monetization: few players pay, so the first purchase matters most (about 49 to 99 Robux). Ladder: convenience (199 to 399), luck and power (499 to 799), identity (999+, round price). Prices ending in 9 below the top. Show the biggest bundle first. Never sell raw victory. Creators keep about 70% of a sale.',
  '- Random rewards: show odds as numbers for every outcome before any paid roll (also when Robux buys keys), no empty results, quantify luck boosts, gate with PolicyService. Pity: hard pity guarantees at N, soft pity raises odds after a threshold, rising odds add per miss; show the counter and never reset it quietly. About five rarity tiers, one colour each.',
  '- Community: create moments worth clipping and a place to share them; Discord with an in-game reward for joining, roles, helpers, a wins channel; give creators codes first, smaller creators convert well; tease updates one reveal at a time.',
  'Use this only where it fits how the game plays; do not list ideas the game cannot use. Tie advice to numbers you read, say it is guidance, and never suggest anything that pressures players, many of them children, to spend or makes stopping hard.',
].join('\n');
