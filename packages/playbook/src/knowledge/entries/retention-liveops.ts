import { define } from './define.js';

export const RETENTION = define('retention', [
  {
    id: 'retention-levers-by-day',
    title: 'Which part of the game each retention day measures',
    body: 'Roblox maps retention windows to systems: day 1 depends on the core loop, the first-time experience and performance; day 7 on the progression system (clear goals, variety, balanced difficulty); day 30 on the endgame (regular updates and social systems). Diagnosing which day is weak tells you which system to work on.',
    actions: [
      'Find the weakest of D1, D7 and D30 against benchmarks, then work on its matching system only.',
    ],
    signals: [
      'get_game_metrics and get_period_summary give D1/D7/D30; compare_similar_games and Roblox benchmarks give comparison points.',
    ],
    tags: ['retention', 'd1', 'd7', 'd30', 'diagnose', 'which system'],
    metrics: ['ForwardD1Retention', 'ForwardD7Retention', 'ForwardD30Retention'],
    sources: ['rbx:production/analytics/retention'],
  },
  {
    id: 'retention-compounding-growth',
    title: 'Retention compounds into growth',
    body: 'Daily players are new players plus returning ones. A small rise in retention adds returning players every day on top of the last, so over weeks it grows the player base far more than the raw percentage suggests. Roblox discovery also rewards strong long-term retention with more impressions, which compounds again.',
    actions: ['Prioritise retention fixes before paying for traffic.'],
    tags: ['growth', 'compounding', 'returning players', 'dau growth'],
    metrics: ['DailyActiveUsers', 'ForwardD1Retention', 'ForwardD7Retention'],
    sources: ['rbx:discovery', 'rbx:production/analytics/acquisition'],
  },
  {
    id: 'daily-rewards',
    title: 'Daily rewards that forgive',
    body: 'A daily login reward gives players a reason to open the game each day and is a cheap resource drip. Streaks raise the pull but punish missed days; habit research suggests a missed day does not break a forming habit, so streaks that pause or allow a free repair keep players without breeding resentment.',
    actions: [
      'Offer a daily reward claimable with one tap on join.',
      'Escalate over a week, and let one missed day keep the streak.',
    ],
    tags: ['daily reward', 'login bonus', 'streak', 'daily'],
    metrics: ['ForwardD7Retention', 'ForwardD30Retention'],
    sources: ['rbx:production/game-design/introduction-to-quest-design', 'doi:10.1002/ejsp.674'],
  },
  {
    id: 'return-reasons',
    title: 'Give players a reason to come back tomorrow',
    body: 'A player who leaves with nothing pending has no reason to return. Offline timers (crops growing, eggs hatching, factories producing), daily quests, scheduled events and a nearly finished goal all create one. Exact countdowns ("ready in 2h 14m") work better than vague promises.',
    actions: [
      'Make sure every session ends with something in progress.',
      'Show exact countdowns and use opt-in notifications for when they finish.',
    ],
    tags: ['return reason', 'offline progress', 'timers', 'appointment', 'comeback'],
    metrics: ['ForwardD1Retention', 'ForwardD7Retention'],
    sources: ['wiki:Zeigarnik_effect', 'rbx:production/promotion/experience-notifications'],
  },
  {
    id: 'experience-notifications',
    title: 'Notifications that bring lapsed players back',
    body: 'Roblox experience notifications let a game message opted-in players (13+) in their Roblox notification stream with a Join button and launch data. Games can show the standard opt-in prompt at a relevant moment; it will not show to under-13s, to players already opted in, or to anyone who saw it in the last 30 days. Notifications should be timely and personal (your crops are ready, a friend beat your score).',
    actions: [
      'Prompt for opt-in right after a moment that implies a future update (a timer started).',
      'Send personal, actionable notifications, not generic "come back" messages.',
      'Track visit rate and unfollow rate per notification category.',
    ],
    tags: ['notifications', 'push', 'lapsed players', 'reengagement', 'opt in'],
    metrics: ['ForwardD7Retention', 'ForwardD30Retention', 'DailyActiveUsers'],
    sources: ['rbx:production/promotion/experience-notifications', 'rbx:discovery'],
    verify:
      'Eligibility, age limits and the 30-day prompt rule can change; check the notifications guide.',
  },
  {
    id: 'cohort-reading',
    title: 'Read retention by cohort, not by calendar',
    body: 'Roblox plots retention by the day a new player first played: the D7 point for 20 June is players who first joined that day and returned a week later. So the newest D7 and D30 points fill in late, and a dip on one date means that day’s new players retained worse, often after a big influx of new users, which is normal and temporary.',
    actions: [
      'Compare cohorts that joined before and after an update.',
      'Do not read missing recent D7/D30 points as a drop; they are not mature yet.',
    ],
    signals: [
      'get_retention shows cohorts from shipLua SDK events; Roblox retention cohorts are in Creator Hub.',
    ],
    tags: ['cohort', 'cohort analysis', 'retention chart', 'first play date', 'mature data'],
    metrics: ['ForwardD1Retention', 'ForwardD7Retention', 'ForwardD30Retention'],
    sources: ['rbx:production/analytics/retention'],
  },
  {
    id: 'influx-dips-retention',
    title: 'A wave of new players lowers retention for a while',
    body: 'When a game is shown to many more people (a front-page spot, a viral video, an ad push), the new arrivals include many who are less suited to it, so day 1 retention for those cohorts dips. Roblox calls this typical and temporary. It is a mix change, not proof that the game got worse.',
    actions: [
      'Before reacting to a D1 dip, check whether new users spiked the same day.',
      'Split retention by acquisition source if you can.',
    ],
    signals: [
      'New users up sharply and D1 down on the same cohorts = mix effect; new users flat and D1 down = the game changed.',
    ],
    tags: ['influx', 'viral', 'retention dip', 'new users spike', 'mix shift'],
    metrics: ['ForwardD1Retention', 'DailyActiveUsers'],
    sources: ['rbx:production/analytics/retention', 'rbx:discovery-faq'],
  },
  {
    id: 'rolling-content',
    title: 'Limited and rotating content brings players back',
    body: 'Items and events available only for a while give players a reason to log in during that window and give owners prestige afterwards. Roblox calls limited-time content essential to LiveOps. Balance it so most players need weeks, not a day, to finish, and avoid making young players feel they must play daily or lose out forever.',
    actions: [
      'Rotate shop or event items on a predictable schedule and announce it.',
      'Bring popular limited items back occasionally so missing one is not permanent.',
    ],
    tags: ['limited time', 'rotation', 'fomo', 'seasonal items', 'event shop'],
    metrics: ['ForwardD7Retention', 'DailyRevenue'],
    sources: [
      'rbx:production/game-design/content-updates',
      'rbx:production/game-design/introduction-to-quest-design',
    ],
  },
]);

export const LIVEOPS = define('liveops', [
  {
    id: 'liveops-four-update-types',
    title: 'The four kinds of LiveOps update',
    body: 'Roblox splits post-launch work into content cadence (small, frequent content on existing systems), major updates (new systems: social, competitive, collections, live events), quality of life (UI, flows, accessibility, performance) and bug fixes. A healthy live game blends all four rather than only shipping content.',
    actions: [
      'Plan each month with at least one content drop, one QoL item and a bug-fix pass; schedule major updates every few months.',
    ],
    tags: ['liveops', 'live operations', 'updates', 'roadmap', 'quality of life', 'bug fixes'],
    metrics: ['ForwardD30Retention', 'DailyActiveUsers'],
    sources: ['rbx:production/game-design/liveops-essentials'],
  },
  {
    id: 'update-cadence',
    title: 'A steady update rhythm',
    body: 'Roblox’s retention guide names a common rhythm: smaller updates on existing mechanics every 2 to 4 weeks and bigger feature updates every 2 to 3 months. Many games release cadence content every two weeks to a month, and a regular schedule teaches players when to check back and gives the team a routine.',
    actions: [
      'Pick a cadence the team can keep for months and publish it to players.',
      'Keep each cadence drop to under about three weeks of work, as Roblox suggests.',
    ],
    signals: [
      'get_update_timing shows when players are on, to pick release hours; get_release_impact shows how each release moved metrics.',
    ],
    tags: ['update schedule', 'cadence', 'weekly update', 'release rhythm', 'roadmap'],
    metrics: ['ForwardD30Retention', 'DailyActiveUsers'],
    sources: ['rbx:production/analytics/retention', 'rbx:production/game-design/content-updates'],
  },
  {
    id: 'cadence-content-choice',
    title: 'Cadence content should reuse existing systems',
    body: 'Cheap, frequent drops come from systems that already support variants: pets, vehicles, weapons, furniture, avatar items, maps and quests. Roblox cites Adopt Me pet variants. If a drop needs a new system, it is an expansion, and a cadence built on expansions burns the team out.',
    actions: [
      'Build systems that make new content mostly art work (data-driven items, recolours, variants).',
      'Theme each drop (a season, a holiday, a collaboration) so assets fit together.',
    ],
    tags: ['content cadence', 'variants', 'themed update', 'pets', 'art pipeline'],
    metrics: ['ForwardD30Retention'],
    sources: [
      'rbx:production/game-design/content-updates',
      'rbx:production/game-design/liveops-essentials',
    ],
  },
  {
    id: 'content-sustainability',
    title: 'Make content last longer than it takes to build',
    body: 'If most players finish new content in a day, the team must release faster and faster. Roblox recommends making cadence content earned over time: add it at the end of progression for veterans, make it limited-time with goals that take weeks, or deliver it through a season pass.',
    actions: [
      'Estimate how long a dedicated player needs to finish each drop; aim for longer than your release interval.',
    ],
    tags: ['content consumption', 'burnout', 'sustainable', 'season pass', 'endgame'],
    metrics: ['ForwardD30Retention'],
    sources: ['rbx:production/game-design/content-updates'],
  },
  {
    id: 'event-planning-kpis',
    title: 'Plan every event around one KPI',
    body: 'Roblox’s LiveOps planning guide: pick the metric the event should move, think through what players will do and how that changes earning and spending, then decide how to announce it. Events usually move several metrics, so name the main one and watch the others as guardrails.',
    actions: [
      'Write the target metric and the expected player actions before building an event.',
      'Estimate the extra currency the event will create (see economy).',
    ],
    tags: ['events', 'kpi', 'liveops planning', 'event design', 'objective'],
    metrics: ['DailyActiveUsers', 'DailyRevenue', 'ForwardD7Retention'],
    sources: ['rbx:production/game-design/liveops-planning'],
  },
  {
    id: 'event-communication',
    title: 'Announce events inside and outside the game',
    body: 'Tell players ahead so they schedule a return, through social channels, the game’s events section, in-game banners and lobby displays. Announcing at the last minute can feel spontaneous but is easily missed. Roblox also stresses designing a memorable start to the event itself.',
    actions: [
      'Create the event in Creator Hub so players can tap Notify Me.',
      'Tease it in-game and on Discord a few days before.',
      'Make the opening moment a spectacle (countdown, world change).',
    ],
    tags: ['announcement', 'teaser', 'event start', 'marketing', 'countdown'],
    metrics: ['DailyActiveUsers'],
    sources: [
      'rbx:production/game-design/liveops-planning',
      'rbx:production/promotion/experience-events',
    ],
  },
  {
    id: 'experience-events-feature',
    title: 'Roblox Events: Notify Me, RSVPs and charts',
    body: 'Creator Hub events appear on the game page and their own shareable page; players can tap Notify Me and get stream and optional push notifications when it starts. An active event under 7 days old, public, with at least 1,000 RSVPs can appear in the Trending Events chart. Events submitted for off-platform featuring need to be set up at least 7 days ahead. Update announcements are limited to 60 characters and one every three days.',
    actions: [
      'Create events early and push players to tap Notify Me.',
      'Use a distinct event thumbnail rather than the game’s main one.',
      'Read event attribution from join context to greet event arrivals.',
    ],
    tags: ['events', 'rsvp', 'notify me', 'trending events', 'update announcements', 'featuring'],
    metrics: ['DailyActiveUsers'],
    sources: ['rbx:production/promotion/experience-events'],
    verify:
      'Thresholds (1,000 RSVPs, 7 days, 10 ongoing events, 60 characters) are Roblox settings that change.',
  },
  {
    id: 'measure-events',
    title: 'Measure an event against the weeks around it',
    body: 'Data should be timely (hourly during the event, to catch over-generous rewards) and comparable: compare the event with the week before and the week after. The real win is a lasting lift in retention or sales after the event, not just a spike during it.',
    actions: [
      'Compare week before, during and after for DAU, retention, revenue and currency balance.',
    ],
    signals: [
      'get_period_summary with a prior-period compare, and list_anomalies for unexpected swings.',
    ],
    tags: ['event analysis', 'before after', 'lift', 'post event'],
    metrics: ['DailyActiveUsers', 'DailyRevenue', 'ForwardD7Retention'],
    sources: ['rbx:production/game-design/liveops-planning'],
  },
  {
    id: 'season-pass-design',
    title: 'Season pass basics',
    body: 'Roblox’s season pass guide: tie missions to the core loop and every system, make it self-explanatory with auto-enrolment and a visible timer, start around one month long with a rest week between seasons, and around ten tiers. A free track for everyone, a premium track with bonus missions and better rewards, and a standout final reward that retires after the season.',
    actions: [
      'Start with roughly 10 tiers and a one-month season, then tune.',
      'Grant earned premium rewards retroactively when a player upgrades mid-season.',
      'Add double XP in the final week as a catch-up.',
    ],
    tags: ['season pass', 'battle pass', 'tiers', 'premium track', 'free track', 'missions'],
    metrics: ['ForwardD7Retention', 'ForwardD30Retention', 'DailyRevenue'],
    sources: [
      'rbx:production/game-design/season-pass-design',
      'rbx:production/game-design/monetization-foundations',
    ],
  },
  {
    id: 'season-missions',
    title: 'Season pass missions',
    body: 'Good missions unlock and reset daily, vary in category (exploration, collection, combat, social, customisation, survival) and difficulty (easy, medium, hard), rarely repeat, and never require spending premium currency. They should leave time for players to do what they already enjoy; if players regularly fail them, interest drops.',
    actions: [
      'Build at least three mission categories from your existing activities.',
      'Make premium-only bonus missions visible to all but completable by pass holders.',
    ],
    tags: ['missions', 'daily missions', 'season pass', 'mission design'],
    metrics: ['ForwardD7Retention'],
    sources: ['rbx:production/game-design/season-pass-design'],
  },
  {
    id: 'qol-updates',
    title: 'Quality of life updates have outsized impact',
    body: 'Smaller than content drops, QoL updates (cleaner UI, smoother flows, accessibility options, performance fixes) remove daily frustrations and build goodwill. Roblox recommends finding them in player feedback about frustrations and time sinks.',
    actions: ['Keep a QoL list from feedback themes and ship a few items with every update.'],
    signals: [
      'get_player_feedback groups complaints into themes; the most repeated frustrations are QoL candidates.',
    ],
    tags: ['quality of life', 'qol', 'polish', 'frustrations', 'player feedback'],
    metrics: ['ForwardD30Retention'],
    sources: ['rbx:production/game-design/liveops-essentials'],
  },
  {
    id: 'bug-triage',
    title: 'Triage bugs by severity, reach and cost',
    body: 'Roblox suggests prioritising bugs by how badly they hurt play, how many players they hit and how long they take to fix. Data-loss and join crashes come first, then progression blockers, then cosmetic issues.',
    actions: ['Score bugs on severity × players affected ÷ effort and fix top-down.'],
    tags: ['bugs', 'triage', 'priority', 'bug fixes'],
    sources: ['rbx:production/game-design/liveops-essentials'],
  },
  {
    id: 'listen-for-the-why',
    title: 'Listen for the reason behind a request',
    body: 'Players suggest features, but the gap they are trying to fill matters more than the exact suggestion. Roblox advises reading the reasoning, which can often be solved in a way that also fits the game’s vision. Combine feedback with analytics before committing.',
    actions: [
      'Group requests by the underlying problem, not the proposed solution.',
      'Check how many players the problem affects in data.',
    ],
    tags: ['player feedback', 'feature requests', 'community', 'discord suggestions'],
    sources: ['rbx:production/game-design/liveops-essentials'],
  },
  {
    id: 'team-sustainability',
    title: 'Keep the cadence humane',
    body: 'Roblox explicitly calls out developer mental health: be realistic about the team’s capacity and keep a release rhythm that leaves room for rest and for work the team finds inspiring. A cadence that collapses after two months hurts retention more than a slower one that holds.',
    actions: [
      'Set the cadence from what the team can sustain for six months, not from what competitors do.',
    ],
    tags: ['burnout', 'crunch', 'team', 'mental health', 'sustainable cadence'],
    sources: ['rbx:production/game-design/liveops-essentials'],
  },
]);
