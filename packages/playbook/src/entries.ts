import type { InsightMetricId } from '@luaflow/contracts';
import type { PlaybookTopicId } from './topics.js';

/** One idea from the playbook, in ShipLua's words. */
export interface PlaybookEntry {
  /** Stable id, used in links (/docs/playbook/<topic>#<id>) and AI citations ("playbook:<id>"). */
  id: string;
  topic: PlaybookTopicId;
  title: string;
  /** What it is and why it works, in two or three sentences. */
  summary: string;
  /** Concrete things a team can build or change. */
  actions: string[];
  /** Common mistakes that undo it. */
  avoid?: string[];
  /** Roblox metrics this idea usually moves. */
  levers: InsightMetricId[];
  /** A well known game that shows it, as an illustration only. */
  example?: string;
  /** Set when the advice depends on a Roblox rule or price that changes: check before relying on it. */
  verify?: string;
}

export const PLAYBOOK_ENTRIES: readonly PlaybookEntry[] = [
  // ── Read your numbers ──
  {
    id: 'four-dashboards',
    topic: 'metrics',
    title: 'The four dashboards',
    summary:
      'Acquisition asks whether your thumbnail and tile turn impressions into plays. Engagement asks whether the loop holds a session. Retention asks whether people come back on day 1, 7 and 30. Monetization asks how many pay and how much.',
    actions: [
      'Look at all four before changing anything, and pick the weakest one.',
      'Change one lever at a time so you can tell what worked.',
    ],
    levers: [
      'DailyActiveUsers',
      'AverageSessionLengthMinutes',
      'ForwardD1Retention',
      'PayingUsersCVR',
    ],
  },
  {
    id: 'retention-compounds',
    topic: 'metrics',
    title: 'Retention compounds',
    summary:
      'Small retention gains multiply over time: a game keeping 40% on day 1 ends up with far more players by day 30 than one at 25%, much more than the 1.6 times the raw numbers suggest. Roblox discovery also favours long term retention, so better retention earns more impressions.',
    actions: [
      'Treat day 1 retention as a growth lever, not only a health check.',
      'Before spending on promotion, make sure the players you bring will stay.',
    ],
    levers: ['ForwardD1Retention', 'ForwardD7Retention', 'ForwardD30Retention', 'DailyActiveUsers'],
  },
  {
    id: 'stat-to-lever',
    topic: 'metrics',
    title: 'Every number has a lever',
    summary:
      'A low play through rate calls for curiosity and social proof on the tile. Low day 1 calls for unfinished goals and progress that starts partly full. Short sessions call for flow and variable rewards. Weak day 7 calls for visible goals and collections. Weak day 30 calls for habits and group identity. Low payer conversion calls for anchoring and an easy first price; low spend per payer calls for a price ladder and visible status.',
    actions: ['Find the failing number on Insights, then open the playbook chapter that moves it.'],
    levers: [
      'ForwardD1Retention',
      'ForwardD7Retention',
      'ForwardD30Retention',
      'AverageSessionLengthMinutes',
      'PayingUsersCVR',
      'DailyRevenue',
    ],
  },
  {
    id: 'platform-shifts',
    topic: 'metrics',
    title: 'Attention is spreading out',
    summary:
      'Roblox keeps growing, but play time is spread across more games and spending per hour has been falling. The very top games hold a smaller share of hours than they used to, which leaves room for new games that retain well.',
    actions: [
      'Compete on retention and a sharp core loop rather than on breadth of content.',
      'Expect seasonal swings around school holidays and plan updates for them.',
    ],
    levers: ['DailyActiveUsers', 'ForwardD30Retention'],
    verify: 'Platform figures change every quarter; read Roblox’s latest investor report.',
  },
  {
    id: 'who-pays',
    topic: 'metrics',
    title: 'Who plays, and who pays',
    summary:
      'The audience is roughly balanced between boys and girls and spread across every region, with Asia growing fastest. Older players spend noticeably more per person, and many players are under thirteen.',
    actions: [
      'Design the first minute so it reads without text for younger and non English speaking players.',
      'Offer identity and convenience purchases older players value, and keep pressure off younger ones.',
    ],
    levers: ['PayingUsersCVR', 'DailyRevenue'],
    verify: 'Only part of the audience is age checked, so splits are estimates.',
  },

  // ── The first minute ──
  {
    id: 'zeigarnik',
    topic: 'first-minute',
    title: 'Leave a task unfinished',
    summary:
      'People keep thinking about tasks they have started but not finished. Hand the player an incomplete goal within the first ten seconds and it stays on their mind after they leave.',
    actions: [
      'Start a quest, build or collection on spawn that cannot be finished in one sitting.',
      'End each session with the next goal already in progress.',
    ],
    levers: ['ForwardD1Retention'],
  },
  {
    id: 'endowed-progress',
    topic: 'first-minute',
    title: 'Start the bar partly full',
    summary:
      'A progress bar that already shows some progress gets finished more often than one starting at zero. Never make a new player begin from nothing.',
    actions: [
      'Give the first level, slot or stamp for free on join.',
      'Show the first milestone as already a quarter done.',
    ],
    levers: ['ForwardD1Retention'],
  },
  {
    id: 'peak-end',
    topic: 'first-minute',
    title: 'Peak and end',
    summary:
      'Players remember the best moment and the last moment of a session most. Put your strongest effect in the first minute and end sessions on a high.',
    actions: [
      'Move your best visual or reward moment into minute one.',
      'Make leaving show a summary of what they earned and what is waiting.',
    ],
    levers: ['ForwardD1Retention', 'AverageSessionLengthMinutes'],
  },
  {
    id: 'cognitive-load',
    topic: 'first-minute',
    title: 'One mechanic, one button, one goal',
    summary:
      'Every extra button, panel or currency in the first minute costs retention. Teach one verb and let the rest unlock later.',
    actions: [
      'Hide every menu that is not needed for the core verb on first join.',
      'Unlock systems one at a time as the player reaches them.',
    ],
    levers: ['ForwardD1Retention'],
  },
  {
    id: 'isolation-effect',
    topic: 'first-minute',
    title: 'Only one thing glows',
    summary:
      'Whatever you want clicked should be the only thing that stands out. Several glowing buttons cancel each other out.',
    actions: ['Highlight only the next step; dim or hide the rest.'],
    levers: ['ForwardD1Retention'],
  },
  {
    id: 'reciprocity',
    topic: 'first-minute',
    title: 'Give before you ask',
    summary:
      'A free item early makes players more willing to give back later, whether that is time, a like or a purchase. A shop popup before any gift does the opposite.',
    actions: [
      'Hand out a free pet, tool or boost in the first thirty seconds.',
      'Ask for a like or favourite only after the first reward lands.',
    ],
    avoid: ['Opening the shop or a purchase prompt in the first thirty seconds.'],
    levers: ['ForwardD1Retention', 'PayingUsersCVR'],
  },
  {
    id: 'first-sixty-seconds',
    topic: 'first-minute',
    title: 'A timeline for the first minute',
    summary:
      'Spawn straight into the world with no logo or cutscene. Do the core verb within ten seconds. Land the first reward by thirty seconds. Open the next loop with a milestone that looks close. Around the one minute mark, give a taste of something premium that expires, so it is missed later.',
    actions: [
      '0 to 5 s: spawn in the world, no intro.',
      '5 to 10 s: the player does the core verb.',
      '10 to 30 s: the first reward lands.',
      '30 to 45 s: show the next milestone, nearly reached.',
      '45 to 60 s: a short premium boost or lucky spin that runs out.',
    ],
    levers: ['ForwardD1Retention', 'PayingUsersCVR'],
    example:
      'Steal a Brainrot lets you steal on your first spawn; Grow a Garden hands you seeds before you decide whether you like it.',
  },
  {
    id: 'day1-killers',
    topic: 'first-minute',
    title: 'What quietly kills day 1',
    summary:
      'Unskippable intros take control away before the game starts. A shop in the first thirty seconds asks before it gives. Walls of tutorial text teach less than a well shaped corridor. A long walk to the fun hides the goal. Lag on join makes players decide the game is bad, without ever blaming performance. Asking for a like first feels like a toll.',
    actions: [
      'Make every intro skippable, or remove it.',
      'Teach by level layout instead of text.',
      'Measure and fix join time and early crashes.',
    ],
    avoid: [
      'Unskippable intros',
      'Shop in the first 30 seconds',
      'Walls of text',
      'A long walk to the fun',
      'Lag on join',
      'Asking for a like first',
    ],
    levers: ['ForwardD1Retention', 'ClientCrashRate15m'],
  },

  // ── Staying rewarding ──
  {
    id: 'reward-schedules',
    topic: 'rewards',
    title: 'Layer the four reward schedules',
    summary:
      'Rewards every Nth action feel calm and suit drip currency. Rewards after an unknown number of actions are the strongest and power crates. Rewards on a fixed timer create appointments. Rewards at random times keep players checking. The best loops run several at once.',
    actions: [
      'Fixed ratio: pay currency per harvest, kill or sale.',
      'Variable ratio: random drops, mutations or crates.',
      'Fixed interval: daily chests and crops that ripen on a clock.',
      'Variable interval: surprise events or weather.',
    ],
    levers: ['AverageSessionLengthMinutes', 'AveragePlayTimeMinutesPerDAU', 'ForwardD7Retention'],
    example:
      'Grow a Garden runs all four: crops ripen on a timer, sales pay per harvest, mutations are random and weather arrives unannounced.',
  },
  {
    id: 'goal-gradient',
    topic: 'rewards',
    title: 'Keep the next goal nearly reached',
    summary:
      'Effort speeds up as a goal gets closer. Always show the next milestone and make it look close.',
    actions: [
      'Show progress toward the next rank, rebirth or area at all times.',
      'Size the first few milestones so each is only a few minutes away.',
    ],
    levers: ['ForwardD7Retention', 'AverageSessionLengthMinutes'],
  },
  {
    id: 'ikea-effect',
    topic: 'rewards',
    title: 'Let players build something',
    summary:
      'People value what they built themselves. Bases, gardens, rooms and loadouts create attachment that makes leaving feel like a loss.',
    actions: ['Give players a space or collection they shape and that persists.'],
    levers: ['ForwardD7Retention', 'ForwardD30Retention'],
  },
  {
    id: 'interrupted-tasks',
    topic: 'rewards',
    title: 'Offline progress as an unfinished job',
    summary:
      'A timer that keeps running while the player is away is a task they carry with them. It turns vague intent into a reason to come back.',
    actions: ['Add growth, crafting or hatching that finishes while offline.'],
    levers: ['ForwardD1Retention', 'ForwardD7Retention'],
  },
  {
    id: 'sunk-effort',
    topic: 'rewards',
    title: 'Make investment visible',
    summary:
      'Showing total playtime and everything collected reminds players how much they have put in, so leaving feels like losing it.',
    actions: ['Add a profile or stats board with total time, items and milestones.'],
    levers: ['ForwardD30Retention'],
  },
  {
    id: 'appointments',
    topic: 'rewards',
    title: 'Appointments',
    summary:
      'A reward that matures on a clock gives a specific reason to return. Be precise: "back in 4h 32m" works better than "come back soon".',
    actions: [
      'Show exact countdowns for crops, chests and events.',
      'Use the countdown in the leave screen.',
    ],
    levers: ['ForwardD1Retention', 'ForwardD7Retention'],
  },
  {
    id: 'forgiving-streaks',
    topic: 'rewards',
    title: 'Streaks with a safety valve',
    summary:
      'Daily streaks bring players back, but a broken streak makes people quit rather than feel guilty. Always forgive one missed day.',
    actions: ['Add one free missed day per streak, or a way to repair it by playing.'],
    avoid: ['Resetting a long streak to zero after a single missed day.'],
    levers: ['ForwardD7Retention', 'ForwardD30Retention'],
  },
  {
    id: 'rotation-scarcity',
    topic: 'rewards',
    title: 'Rotate, do not only add',
    summary:
      'Retiring items for good rewards the players who were there and brings lapsed players back to see what changed. Adding only serves people already playing.',
    actions: ['Run limited shops and seasonal items that leave and do not return.'],
    levers: ['ForwardD30Retention', 'DailyActiveUsers'],
  },
  {
    id: 'hook-model',
    topic: 'rewards',
    title: 'The hook loop',
    summary:
      'Trigger, action, variable reward, investment. Whatever the player leaves behind, like a growing crop or a half built base, becomes the trigger for the next visit.',
    actions: ['Check that each session ends with something invested that pays off next time.'],
    levers: ['ForwardD7Retention', 'ForwardD30Retention'],
  },
  {
    id: 'update-cadence',
    topic: 'rewards',
    title: 'A steady update rhythm',
    summary:
      'Players learn your rhythm. A weekly update teaches them to check; an irregular one teaches them not to. Announcing first builds anticipation that is often bigger than the drop itself. Habits take around two months to settle, so the day 30 to day 90 window is where players stop deciding and just play.',
    actions: [
      'Pick a weekly update day and keep it.',
      'Tease each update a few days before it lands.',
      'Plan around school holidays.',
    ],
    levers: ['ForwardD30Retention', 'DailyActiveUsers'],
  },

  // ── Solo and multiplayer ──
  {
    id: 'audience-effects',
    topic: 'social',
    title: 'What an audience changes',
    summary:
      'People grind longer when someone can see them. Rare items are bought to be seen, and another player wearing an item is the best advert for it. Joining a group makes its status personal, leaderboards make a good result feel urgent, and players only fear missing what they can see others have.',
    actions: [
      'Make rare items visible to other players in the world.',
      'Add a leaderboard or showcase where results are seen.',
    ],
    levers: ['AverageSessionLengthMinutes', 'PayingUsersCVR', 'DailyRevenue'],
  },
  {
    id: 'solo-needs',
    topic: 'social',
    title: 'Designing for solo play',
    summary:
      'Solo players need real choice, a challenge just above their skill, and a sense that other people exist somewhere: pets, companions, ghosts or leaderboards.',
    actions: [
      'Offer choices over what to do next, not one fixed path.',
      'Make failure quick and cheap so retrying feels fine.',
    ],
    levers: ['ForwardD1Retention', 'AverageSessionLengthMinutes'],
    example:
      'Brookhaven supplies props and lets players bring the purpose; Tower of Hell works because failing is instant.',
  },
  {
    id: 'solo-vs-social',
    topic: 'social',
    title: 'Solo versus social trade offs',
    summary:
      'Solo leaning games hold day 1 at any population but have shorter sessions, weaker day 30 and lower spend. Social leaning games have longer sessions, stronger day 30, higher spend and real word of mouth, but look broken when servers are empty and can spiral down.',
    actions: [
      'Let players progress privately, then bring results to a shared space where they are seen.',
      'Fill servers well (smaller max size, smart matchmaking) if the game depends on others.',
    ],
    levers: ['ForwardD30Retention', 'AverageSessionLengthMinutes', 'DailyRevenue'],
    example:
      'Pet Simulator 99 and Grow a Garden let you farm at your own pace, then show off in a shared plaza.',
  },

  // ── Monetization ──
  {
    id: 'robux-math',
    topic: 'monetization',
    title: 'What a sale is worth',
    summary:
      'Roblox keeps about 30% of a game pass or product sale, and cashing out through DevEx pays far less per Robux than players pay to buy it. Players often hold odd leftover balances, because Robux bundles come in fixed sizes.',
    actions: [
      'Plan revenue on roughly 70% of the list price.',
      'Price some items just under common leftover balances.',
    ],
    levers: ['DailyRevenue'],
    verify:
      'Fees, Robux bundle prices and DevEx rates change; check the Creator Hub before building a revenue model.',
  },
  {
    id: 'first-purchase',
    topic: 'monetization',
    title: 'Design for the first purchase',
    summary:
      'Only a small share of players ever pay, and a player who has paid once is far more likely to pay again. A cheap, clearly good first offer matters more than any expensive item.',
    actions: [
      'Offer a starter item at 49 to 99 Robux that exists to break the threshold, not to make profit.',
      'Track payer conversion and spend per payer separately.',
    ],
    levers: ['PayingUsersCVR'],
  },
  {
    id: 'charm-pricing',
    topic: 'monetization',
    title: 'Prices ending in nine',
    summary:
      'People read prices left to right, so 499 feels like four hundred something. Exact looking prices like 349 read as fair; round prices read as premium and suit status items.',
    actions: [
      'End convenience and power prices in 9.',
      'Use round prices for VIP and identity items.',
    ],
    levers: ['PayingUsersCVR', 'DailyRevenue'],
  },
  {
    id: 'shop-shape',
    topic: 'monetization',
    title: 'How to shape a shop',
    summary:
      'The first price seen sets the scale, so show the biggest bundle first. A clearly worse decoy option makes your target look better. Prices that are too low make an item look useless. Bundles make items hard to compare, which protects margin.',
    actions: [
      'Lead the shop with the most expensive bundle.',
      'Add a decoy next to the option you want sold.',
      'Do not underprice your best pass.',
    ],
    levers: ['PayingUsersCVR', 'DailyRevenue'],
  },
  {
    id: 'pass-ladder',
    topic: 'monetization',
    title: 'A four step game pass ladder',
    summary:
      'Around 49 to 99 Robux: a small cosmetic or starter boost to get a first purchase. 199 to 399: convenience such as auto collect, storage or speed, which sells time and causes the least resentment. 499 to 799: multipliers and luck, often the top earning band in simulators. 999 and up: VIP, exclusive areas and unique cosmetics, priced round and described plainly.',
    actions: ['Check you have at least one item in each band.', 'Sell convenience before power.'],
    avoid: ['Selling raw victory. Sell time, luck, expression and access.'],
    levers: ['PayingUsersCVR', 'DailyRevenue'],
  },
  {
    id: 'infinite-pack',
    topic: 'monetization',
    title: 'The endless offer ladder',
    summary:
      'A chain of offers with rising prices, from about 50 Robux up to a few thousand, where each step gives more than the last and there is no final purchase. It refreshes on a schedule with a new theme, so no single decision ever feels large.',
    actions: [
      'Make each step’s reward grow as fast as its price.',
      'Refresh the ladder with each update and give it exclusive items.',
    ],
    levers: ['DailyRevenue'],
  },

  // ── RNG and pity ──
  {
    id: 'crate-psychology',
    topic: 'rng',
    title: 'What happens when a crate opens',
    summary:
      'Unpredictable payouts drive the most persistent effort of any schedule. The excitement peaks during the wait, so the opening animation is part of the reward. A result one tier below the top reads as "almost". Players believe a bad run means a good result is due, and letting them pick a crate makes identical odds feel better.',
    actions: [
      'Invest in the opening animation and escalate the reveal by rarity.',
      'Let players choose between crates or eggs even when the odds match.',
    ],
    levers: ['AverageSessionLengthMinutes', 'DailyRevenue'],
  },
  {
    id: 'pity-systems',
    topic: 'rng',
    title: 'Hard pity, soft pity and rising odds',
    summary:
      'Hard pity guarantees the top tier after a set number of opens and removes the worst case. Soft pity raises the odds after a threshold so it feels like it is heating up. Rising odds add a little chance on every miss and reset on a win: the same average, without brutal streaks. A visible counter like "34 of 50" turns frustration into a goal.',
    actions: [
      'Show the pity counter to the player.',
      'Keep one counter per rarity so no session feels like pure loss.',
      'Never reset or change a counter quietly.',
    ],
    avoid: ['Moving odds or counters without telling players.'],
    levers: ['ForwardD7Retention', 'DailyRevenue'],
  },
  {
    id: 'rarity-tiers',
    topic: 'rng',
    title: 'Rarity that means something',
    summary:
      'About five tiers works best (for example 55%, 27%, 12%, 5% and 1%): more dilutes meaning, fewer flattens the chase. Give each tier one colour and use it nowhere else. Make the top tier look many times bigger, not slightly bigger. Show the whole pool, because knowing what is inside creates specific wants, and sets pull harder than single items.',
    actions: [
      'Lock one colour to each tier.',
      'Show every item in the pool with its odds.',
      'Group items into sets with a reward for completing them.',
      'Ask: would a player clip and post a top tier pull?',
    ],
    levers: ['ForwardD7Retention', 'DailyRevenue'],
  },
  {
    id: 'paid-random-rules',
    topic: 'rng',
    title: 'Rules for paid random items',
    summary:
      'Roblox requires odds for every possible outcome to be shown as numbers before purchase, including when Robux buys the key or currency used to open it. Every outcome must give something. Luck boosters must say how much they change the odds. Players who are not eligible must be gated with PolicyService, including for trading.',
    actions: [
      'Show exact odds for every outcome before purchase.',
      'Remove empty or "nothing" results.',
      'State the effect of each luck boost in numbers.',
      'Check PolicyService before offering paid random items or trading.',
    ],
    levers: [],
    verify:
      'Roblox updated these rules in 2026 and may again; read the current Roblox policy on paid random items before shipping.',
  },

  // ── Community ──
  {
    id: 'share-loop',
    topic: 'community',
    title: 'The sharing loop',
    summary:
      'A moment worth sharing happens, there is somewhere to share it, sharing earns status in the group, the post reaches new people, and newcomers create new moments. Your job is the first two steps.',
    actions: [
      'Design rare, dramatic moments that are worth recording.',
      'Give players a place to share them.',
    ],
    levers: ['DailyActiveUsers', 'ForwardD30Retention'],
    example: 'Grow a Garden grew mostly by word of mouth, not advertising.',
  },
  {
    id: 'discord',
    topic: 'community',
    title: 'Discord that people stay in',
    summary:
      'Reward the join with something in game instead of posting a bare invite. Use roles as a ladder, with verified roles for owners of rare items. Give people jobs like tester, bug hunter or event helper. Run a wins channel where players post rare pulls.',
    actions: [
      'Add an in game reward for joining the Discord.',
      'Create verified roles for rare item owners.',
      'Recruit testers and helpers from the community.',
    ],
    levers: ['ForwardD30Retention'],
  },
  {
    id: 'clips-and-fans',
    topic: 'community',
    title: 'Clips and fan work',
    summary:
      'Give people reasons to record: rare pulls, huge numbers and dramatic fails. A recognisable visual style matters more than detail in a thumbnail. Featuring player clips in game motivates creators more than currency, and fan wikis and value lists make items feel like real assets.',
    actions: ['Feature community clips in game.', 'Support the fan wiki and value lists.'],
    levers: ['DailyActiveUsers'],
  },
  {
    id: 'creators-teasers',
    topic: 'community',
    title: 'Creators, giveaways and teasers',
    summary:
      'Give codes and exclusives to creators before asking for coverage. Smaller creators often convert better per view than the biggest channels, and naming an item after a creator keeps them talking. Make giveaway entry take a little effort and always show the winners. Reveal one thing at a time: a silhouette beats a full reveal.',
    actions: [
      'Build relationships with creators in the 10k to 100k subscriber range.',
      'Run a multi day teaser before each update.',
      'Publish giveaway winners every time.',
    ],
    avoid: ['Unverified giveaways, which damage trust in every future one.'],
    levers: ['DailyActiveUsers'],
  },
  {
    id: 'rivalries',
    topic: 'community',
    title: 'Rivalries are free marketing',
    summary:
      'A friendly, staged rivalry between two games or teams gives players a side to pick and a reason to talk about both.',
    actions: ['Consider a crossover or friendly competition with another game.'],
    levers: ['DailyActiveUsers'],
  },

  // ── Order of work ──
  {
    id: 'order-day1',
    topic: 'order-of-work',
    title: '1. Fix day 1',
    summary:
      'Instrument everything first. Land the first reward inside thirty seconds, keep minute one to one mechanic, and fix load times. First target: about 20% day 1 retention.',
    actions: [
      'Track a tutorial funnel with the SDK.',
      'First reward inside 30 seconds.',
      'One mechanic in minute one.',
      'Fix join time and early crashes.',
    ],
    levers: ['ForwardD1Retention', 'ClientCrashRate15m'],
  },
  {
    id: 'order-day7',
    topic: 'order-of-work',
    title: '2. Build day 7',
    summary:
      'Add a milestone ladder with no dead ends, a collection to complete, a daily hook with a safety valve, and one social feature. First target: about 8% day 7 retention.',
    actions: [
      'Milestone ladder with no dead ends.',
      'A collection to complete.',
      'A daily reward with a forgiven missed day.',
      'One social feature.',
    ],
    levers: ['ForwardD7Retention'],
  },
  {
    id: 'order-pricing',
    topic: 'order-of-work',
    title: '3. Add pricing',
    summary:
      'A cheap first purchase, a four step ladder, convenience before power, and random items last, with odds and pity. Track payer conversion and spend per payer apart.',
    actions: [
      'A 49 Robux first purchase.',
      'A four band price ladder.',
      'Convenience before power.',
      'Random items last, with odds and pity.',
    ],
    levers: ['PayingUsersCVR', 'DailyRevenue'],
  },
  {
    id: 'order-community',
    topic: 'order-of-work',
    title: '4. Grow the community',
    summary:
      'A weekly rhythm, a Discord with a rewarded join, a teaser before each drop and early creator relationships. First target: about 3% day 30 retention.',
    actions: [
      'A weekly update rhythm.',
      'Discord with a rewarded join.',
      'A teaser ramp before each drop.',
      'Creator relationships.',
    ],
    levers: ['ForwardD30Retention', 'DailyActiveUsers'],
  },
];

export const playbookEntry = (id: string): PlaybookEntry | undefined =>
  PLAYBOOK_ENTRIES.find((entry) => entry.id === id);

export const entriesForTopic = (topic: PlaybookTopicId): PlaybookEntry[] =>
  PLAYBOOK_ENTRIES.filter((entry) => entry.topic === topic);

/** Where an entry lives on the public resource center. */
export const playbookHref = (entry: Pick<PlaybookEntry, 'id' | 'topic'>): string =>
  `/docs/playbook/${entry.topic}#${entry.id}`;

/** How the AI cites an entry. */
export const playbookRef = (id: string): string => `playbook:${id}`;
