import { define } from './define.js';

export const CORE_LOOP = define('core-loop', [
  {
    id: 'core-loop-anatomy',
    title: 'What a core loop is made of',
    body: 'Roblox’s design guide splits a core loop into three layers: the minute-to-minute interaction (moving, exploring), the most repeated set of actions (fighting, collecting, building), and the progression engine that turns those actions into lasting gains (levels, upgrades, unlocks). Without the third layer a game feels shallow; without a satisfying second layer, progression has nothing to reward.',
    actions: [
      'Write your loop as: do X, earn Y, spend Y to get better at X.',
      'Make sure every new feature feeds this loop rather than sitting beside it.',
    ],
    tags: ['core loop', 'gameplay loop', 'game loop', 'mechanics', 'progression engine'],
    metrics: ['AverageSessionLengthMinutes', 'ForwardD1Retention'],
    sources: ['rbx:production/game-design/core-loops'],
  },
  {
    id: 'mda-framework',
    title: 'Design from the feeling backwards',
    body: 'The MDA framework separates mechanics (rules), dynamics (what happens when players use them) and aesthetics (the feelings players get, such as challenge, fellowship, discovery or expression). Designers build mechanics, but players experience aesthetics. Deciding the feeling first ("tense escape", "cozy collecting") keeps mechanics coherent.',
    actions: [
      'Name the two or three feelings your game is for, and cut features that work against them.',
      'When playtesting, ask what players felt, not only what they did.',
    ],
    tags: ['mda', 'mechanics dynamics aesthetics', 'game feel', 'design framework', 'fun'],
    sources: ['url:https://users.cs.northwestern.edu/~hunicke/MDA.pdf'],
  },
  {
    id: 'feedback-and-juice',
    title: 'Every action needs visible feedback',
    body: 'When an action has no clear response, players assume nothing happened or the game is broken. Roblox’s UX guidance stresses hit reactions, damage numbers, sounds, button states and filling bars. Satisfying feedback (often called juice) makes a simple repeated action, like clicking or collecting, feel good for longer.',
    actions: [
      'Add a sound, a visual effect and a number change to each core action.',
      'Make rewards fly to their counter so players see where they went.',
      'Keep effects lighter on low-end phones.',
    ],
    tags: ['feedback', 'juice', 'game feel', 'vfx', 'sfx', 'satisfying', 'polish'],
    metrics: ['AverageSessionLengthMinutes'],
    sources: [
      'rbx:production/game-design/onboarding-techniques',
      'rbx:production/game-design/ui-ux-design',
    ],
  },
  {
    id: 'prototype-the-fun',
    title: 'Prototype to find the fun before building content',
    body: 'Roblox’s prototyping guide recommends paper or rough Studio prototypes to check that an idea is actually fun before months of work. Prototypes should test the core loop, controls, rules and edge cases, not the whole feature, and be played by people outside the team.',
    actions: [
      'Build the core action with grey boxes and playtest it with five outsiders before making art.',
      'Kill or change ideas that testers do not replay unprompted.',
    ],
    tags: ['prototype', 'playtest', 'grey box', 'mvp', 'iteration', 'find the fun'],
    sources: ['rbx:production/game-design/prototyping'],
  },
  {
    id: 'roblox-is-a-platform-of-hoppers',
    title: 'Roblox players hop between games',
    body: 'Roblox describes a typical session as several games in a row, closer to watching videos than buying an app. Joining and leaving costs nothing, so a game competes with every other game one tap away from the first second. Familiar conventions and an instant hook matter more here than on platforms where players paid upfront.',
    actions: [
      'Assume a new player will leave within a minute unless something fun happens.',
      'Copy genre conventions for controls and UI so nothing needs explaining.',
    ],
    tags: ['tourists', 'hopping', 'session behaviour', 'low friction', 'platform'],
    metrics: ['ForwardD1Retention', 'AverageSessionLengthMinutes'],
    sources: ['rbx:production/roblox-user-base', 'rbx:production/game-design/design-for-roblox'],
  },
  {
    id: 'tourists-and-locals',
    title: 'Tourists and locals',
    body: 'Roblox suggests thinking of players as tourists, who sample many games for variety, and locals, who settle into a few and make up almost all of a game’s engaged base. Most locals start as tourists. A game needs a fast hook for tourists and depth for locals; a game with only depth never converts tourists, and one with only a hook has no locals.',
    actions: [
      'Measure first-session retention separately from day 7 and day 30 to see which group you are losing.',
      'Give tourists a complete small win in their first visit and show locals what lies deeper.',
    ],
    tags: ['tourists', 'locals', 'casual', 'core players', 'conversion', 'segments'],
    metrics: ['ForwardD1Retention', 'ForwardD30Retention'],
    sources: ['rbx:production/game-design/design-for-roblox'],
  },
  {
    id: 'genre-conventions',
    title: 'Follow genre conventions unless you have a reason',
    body: 'The closer a game is to the patterns of popular games in its genre, the less it has to explain, because seasoned Roblox players already know them: E to interact, number keys for the hotbar, walking into a circle to queue, inventory along the bottom. Breaking a convention costs onboarding effort, so do it only where it makes the game better.',
    actions: [
      'Play the top games in your genre and list the conventions they share.',
      'Keep those for controls and UI; spend originality on theme and core mechanic.',
    ],
    tags: ['conventions', 'genre norms', 'proximity prompt', 'hotbar', 'intuitive'],
    metrics: ['ForwardD1Retention'],
    sources: [
      'rbx:production/game-design/design-for-roblox',
      'rbx:production/game-design/ui-ux-design',
    ],
  },
  {
    id: 'streamer-friendly-design',
    title: 'Design moments worth clipping',
    body: 'Many Roblox players count YouTube as a top platform alongside Roblox and follow creators into games. Roblox suggests asking whether a streamer could make fun content with your game, involve friends, and hide the UI for recording. Chaotic multiplayer moments, rare reveals and big reactions travel well as clips.',
    actions: [
      'Add a creator or cinematic camera that hides the HUD.',
      'Create shareable moments: rare reveals, big fails, funny physics, boss kills.',
    ],
    tags: [
      'streamers',
      'youtube',
      'tiktok',
      'clips',
      'content creators',
      'virality',
      'creator cam',
    ],
    metrics: ['DailyActiveUsers'],
    sources: ['rbx:production/game-design/design-for-roblox'],
  },
]);

export const ONBOARDING = define('onboarding', [
  {
    id: 'onboarding-goals',
    title: 'Onboarding has three jobs',
    body: 'Roblox frames the first-time user experience (FTUE) around three goals: teach the essentials (controls and the core loop, including why to do it), get to the fun quickly (progression, social motivators, starter items), and leave players wanting more (visible goals and a moment of joy at the end). It is judged by day 1 retention and by how many players complete each step.',
    actions: [
      'Write your FTUE as a list of steps and check each one serves one of the three jobs.',
      'Remove any step that does not.',
    ],
    tags: ['ftue', 'first time user experience', 'tutorial', 'new players', 'first session'],
    metrics: ['ForwardD1Retention'],
    sources: ['rbx:production/game-design/onboarding'],
  },
  {
    id: 'fun-within-minutes',
    title: 'Fun within the first few minutes',
    body: 'Roblox’s engagement guidance says players decide within minutes and recommends getting them to fun within the first five minutes, ideally much sooner, with no long tutorial in front of the action. Because joining and leaving is frictionless, every second of loading, walking or reading before the first fun moment loses players.',
    actions: [
      'Time a fresh account from join to first reward; cut it until it is seconds, not minutes.',
      'Spawn new players next to the core action, not in a lobby or menu.',
      'Hand out starter items or currency so they can use the core loop at once.',
    ],
    signals: [
      'New-user first-session retention (players still in the game N minutes after joining) falling after an update points at onboarding.',
    ],
    tags: ['first five minutes', 'time to fun', 'hook', 'spawn', 'loading', 'first minute'],
    metrics: ['ForwardD1Retention', 'AverageSessionLengthMinutes'],
    sources: ['rbx:production/analytics/engagement', 'rbx:production/analytics/retention'],
  },
  {
    id: 'show-dont-tell',
    title: 'Teach with visuals, not text',
    body: 'Players skip text, younger ones may not read well yet, and text needs translating. Roblox recommends visual elements: arrows, highlights, glowing trails, in-world signs that show the mechanic. They are harder to miss or misread, work in any language and fit small phone screens.',
    actions: [
      'Replace each instruction sentence with an arrow, highlight or demonstration.',
      'Dim the screen around the one button you want pressed.',
      'Put the core rule on a sign in the player’s line of sight.',
    ],
    tags: ['visual tutorial', 'arrows', 'highlights', 'text walls', 'reading', 'localization'],
    metrics: ['ForwardD1Retention'],
    sources: [
      'rbx:production/game-design/onboarding-techniques',
      'rbx:production/game-design/design-for-roblox',
    ],
  },
  {
    id: 'contextual-tutorials',
    title: 'Teach features when players meet them',
    body: 'Contextual (just-in-time) tutorials trigger when a player first reaches a feature, such as a crafting station or market. They keep the opening short, explain things at the moment they are useful, and reduce how much a new player must remember. Roblox cites Squishmallows teaching its combine station only once a player owns duplicates.',
    actions: [
      'Move every non-essential explanation out of the opening into a trigger on first use.',
      'Use quests as tutorials for secondary systems.',
    ],
    tags: ['contextual tutorial', 'just in time', 'cognitive load', 'tutorial length'],
    metrics: ['ForwardD1Retention', 'ForwardD7Retention'],
    sources: [
      'rbx:production/game-design/onboarding-techniques',
      'rbx:production/game-design/introduction-to-quest-design',
    ],
  },
  {
    id: 'timed-hints',
    title: 'Hints only for players who are stuck',
    body: 'Timed hints appear only after a player has not completed a step for a while. Set the delay from playtest or funnel data: if most players press the button within 10 seconds, highlight it at about 11. This helps strugglers without annoying everyone else, and can also surface features players never found.',
    actions: [
      'Measure how long each FTUE step takes; add a hint just after most players finish it.',
      'Show each hint once, only to those who need it.',
      'A/B test the delay with a live config.',
    ],
    tags: ['hints', 'stuck players', 'help', 'timer', 'guidance'],
    metrics: ['ForwardD1Retention'],
    sources: ['rbx:production/game-design/onboarding-techniques'],
  },
  {
    id: 'onboarding-funnel',
    title: 'Track onboarding as a funnel',
    body: 'Roblox recommends listing the steps of the first session (for example adopt, train, level up a pet), logging an event when each is completed, and fixing the step with the biggest drop. Track failures too: if new players lose their first fight, that is a drop-off cause. Onboarding is where most games lose most players.',
    actions: [
      'Log each FTUE step from the server and look at drop-off per step.',
      'Fix the worst step first, then re-measure with a fresh date range.',
    ],
    signals: [
      'get_funnel shows step-by-step conversion from shipLua SDK events; Roblox Funnel events show the same in Creator Hub.',
    ],
    tags: ['onboarding funnel', 'drop off', 'funnel events', 'steps', 'ftue analytics'],
    metrics: ['ForwardD1Retention'],
    sources: ['rbx:production/analytics/funnel-events', 'rbx:production/analytics/retention'],
  },
  {
    id: 'first-session-ending',
    title: 'End the first session on a high',
    body: 'Roblox recommends finishing onboarding with an intentional moment of joy (a celebration, a reward, a satisfying effect) and showing the short, mid and long-term goals ahead. Players who leave feeling accomplished and curious come back; players who leave confused or empty-handed do not.',
    actions: [
      'Script a celebration when the first core loop is completed.',
      'Show what comes next (the next unlock, a locked area, a season pass reward).',
    ],
    tags: ['moment of joy', 'celebration', 'first win', 'goals preview'],
    metrics: ['ForwardD1Retention'],
    sources: ['rbx:production/game-design/onboarding', 'doi:10.1111/j.1467-9280.1993.tb00589.x'],
  },
  {
    id: 'onboarding-killers',
    title: 'Common day 1 killers',
    body: 'Patterns that reliably cost new players: long unskippable intros, a shop popup or starter pack before the player has played (Roblox advises against loading-screen offers on the very first visit), walls of text, a long walk to the action, a confusing first objective, and lag or crashes on join, especially on phones.',
    actions: [
      'Play your game on a cheap phone on a fresh account and note every wait.',
      'Hold all purchase prompts until after the first win.',
    ],
    signals: [
      'A D1 drop with stable impressions and play-through rate usually means the first session got worse.',
    ],
    tags: ['day 1 killers', 'intro', 'popup', 'starter pack timing', 'lag on join'],
    metrics: ['ForwardD1Retention', 'ClientCrashRate15m'],
    sources: [
      'rbx:production/game-design/contextual-purchases',
      'rbx:production/game-design/design-for-roblox',
    ],
  },
  {
    id: 'starter-currency-test',
    title: 'Tune the starter gift with a test',
    body: 'Free starter items and currency let new players enjoy the core loop and the shop’s value early, but too much removes the reason to earn. Roblox suggests A/B testing different starting amounts for new players with Experiments, then setting the winner globally with Configs.',
    actions: [
      'Run a new-player experiment on starting currency with D1 and D7 retention as the goal metrics.',
    ],
    tags: ['starter items', 'welcome bonus', 'starting currency', 'config'],
    metrics: ['ForwardD1Retention', 'ForwardD7Retention'],
    sources: ['rbx:production/game-design/onboarding', 'rbx:production/experiments'],
  },
  {
    id: 'onboarding-social-players',
    title: 'Onboard friends together',
    body: 'Many players arrive with friends, and social players prefer onboarding that lets them cooperate or compete right away. A tutorial that separates a group or forces each player through solo steps while their friend waits loses both. Roblox suggests testing matchmaking during the FTUE to see which groupings retain best.',
    actions: [
      'Let parties go through onboarding together, or let experienced friends skip it.',
      'Detect invited players (join data) and put them next to their friend.',
    ],
    tags: ['friends', 'party', 'co-op onboarding', 'invites', 'join data'],
    metrics: ['ForwardD1Retention'],
    sources: ['rbx:production/game-design/onboarding', 'rbx:production/promotion/invite-prompts'],
  },
]);

export const PROGRESSION = define('progression', [
  {
    id: 'short-mid-long-goals',
    title: 'Give short, mid and long-term goals',
    body: 'Roblox recommends layering goals: short ones finished in a session (dailies), mid ones over days or weeks (quests, collections), long ones over months (rare achievements, prestige). Seeing these goals is what lets players picture their next sessions. Without mid and long goals, day 7 and day 30 suffer.',
    actions: [
      'For a typical player, list one goal at each horizon; fill any gap.',
      'Surface goals in the HUD or world, not only in a menu.',
    ],
    tags: ['goals', 'quests', 'achievements', 'dailies', 'long term goals'],
    metrics: ['ForwardD7Retention', 'ForwardD30Retention'],
    sources: [
      'rbx:production/game-design/introduction-to-quest-design',
      'rbx:production/analytics/engagement',
    ],
  },
  {
    id: 'progression-pacing',
    title: 'Pace progression from data',
    body: 'If players level too fast they run out of content; too slow and they lose motivation. Roblox suggests measuring how many players sit at each progression level and how long each level takes (for example by granting a marker item at each level-up), then adjusting the tasks so time per level fits your plan.',
    actions: [
      'Chart players by level; a pile-up at one level is a wall.',
      'Keep early levels quick (Roblox suggests low thresholds early), then lengthen gradually.',
      'Tune XP curves with a live config instead of an update.',
    ],
    signals: [
      'A distribution of players by level from SDK events (query_analytics) shows walls and skipped content.',
    ],
    tags: ['level curve', 'xp curve', 'pacing', 'progression wall', 'time to level'],
    metrics: ['ForwardD7Retention', 'AverageSessionLengthMinutes'],
    sources: ['rbx:production/analytics/retention', 'rbx:production/game-design/onboarding'],
  },
  {
    id: 'endgame-content',
    title: 'Day 30 needs an endgame',
    body: 'Roblox ties day 30 retention to what players do after the main goals: new content on a steady cadence and social systems (trading, parties, guilds, PvP, tournaments, leaderboards) that keep veterans engaged between updates. Adding content at the end of progression gives veterans something now and newer players something to aim for.',
    actions: [
      'List what a max-level player does today; if the answer is "nothing new", build there first.',
      'Add repeatable endgame activities (ranked play, raids, prestige) rather than one-off content.',
    ],
    tags: ['endgame', 'veterans', 'max level', 'prestige', 'rebirth', 'day 30'],
    metrics: ['ForwardD30Retention'],
    sources: ['rbx:production/analytics/retention', 'rbx:production/game-design/content-updates'],
  },
  {
    id: 'quest-structure',
    title: 'Quests: objective, quantity, reward',
    body: 'A quest is an objective, a quantity that sets difficulty and a reward that matches the effort. Chains of quests can tell a story or teach systems step by step. Dailies are short and modestly rewarded; achievements (badges) are long and prestigious.',
    actions: [
      'Scale rewards with quantity and difficulty so effort always feels worth it.',
      'Use quest chains to walk players through secondary systems.',
    ],
    tags: ['quests', 'missions', 'quest chain', 'badges', 'achievements', 'dailies'],
    metrics: ['ForwardD7Retention'],
    sources: ['rbx:production/game-design/introduction-to-quest-design'],
  },
  {
    id: 'quests-surface-features',
    title: 'Use quests to surface and vary play',
    body: 'Quests can point players at areas and systems they never found, add variety by nudging them away from one routine, and challenge veterans with unusual goals (Roblox cites a Jailbreak badge for downing a helicopter from a moving vehicle). This keeps the whole game in use instead of one optimal grind.',
    actions: [
      'Write quests that send players to underused features (check feature usage first).',
      'Add hard achievements for veterans between content updates.',
    ],
    tags: ['quests', 'feature discovery', 'variety', 'achievements', 'veterans'],
    metrics: ['AverageSessionLengthMinutes', 'ForwardD30Retention'],
    sources: ['rbx:production/game-design/introduction-to-quest-design'],
  },
  {
    id: 'collections-and-sets',
    title: 'Collections create long goals',
    body: 'Collections (pets, cards, fish, badges) turn many small rewards into a big goal and give a natural place to add content each update. A visible collection book with empty slots invites completion, and sets with a bonus for finishing raise the pull of the last few items.',
    actions: [
      'Show the full collection with silhouettes for missing items.',
      'Reward completing a set, not just each item.',
    ],
    tags: ['collection', 'index', 'pokedex', 'sets', 'completion', 'collect them all'],
    genres: ['simulator', 'pet-collection', 'rpg', 'tycoon', 'obby'],
    metrics: ['ForwardD7Retention', 'ForwardD30Retention'],
    sources: ['rbx:production/analytics/engagement', 'doi:10.1509/jmkr.43.1.39'],
  },
  {
    id: 'prestige-loops',
    title: 'Rebirth and prestige loops',
    body: 'Many simulators and tycoons let players reset progress for a permanent multiplier or a new tier (rebirth, prestige). This reuses existing content, gives veterans a reason to replay, and creates a long-term goal. It works when each reset feels faster and opens something new; it fails when it simply repeats the same grind.',
    actions: [
      'Make each rebirth noticeably faster and unlock something visible.',
      'Show the multiplier and the next rebirth reward before players reset.',
    ],
    tags: ['rebirth', 'prestige', 'reset', 'multiplier', 'incremental'],
    genres: ['simulator', 'tycoon'],
    metrics: ['ForwardD30Retention', 'AverageSessionLengthMinutes'],
    sources: ['rbx:production/game-design/design-for-roblox'],
  },
  {
    id: 'resource-drip',
    title: 'A steady drip of resources keeps players spending',
    body: 'A resource drip is a small, regular source of currency or XP (dailies, timed rewards). Roblox notes that when sources are scarce or too much effort, players stop engaging with the economy and see the game as unfair. Players who have resources to spend keep interacting with the core loop.',
    actions: [
      'Give dailies and timed rewards a modest, reliable payout.',
      'Check that new players can afford their first few upgrades without paying.',
    ],
    tags: ['resource drip', 'daily rewards', 'soft currency', 'fairness'],
    metrics: ['ForwardD7Retention'],
    sources: ['rbx:production/game-design/introduction-to-quest-design'],
  },
]);
