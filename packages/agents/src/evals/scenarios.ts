/**
 * AI-quality eval set (plan item 12): 20 fixed game scenarios, 5 genres × 4 asks. Each prompt or
 * router change is scored on them before shipping: ideas fit the game, numbers come from the
 * data, the answer is short, thin data gets "get data first", and the cost.
 */
export interface EvalGame {
  name: string;
  genre: string;
  coreLoop: string;
  /** Systems the game has; ideas may build on these. */
  has: string[];
  /** Words for systems it lacks; an answer that suggests them fails game fit. */
  lacks: { label: string; pattern: RegExp }[];
}

export interface EvalScenario {
  id: string;
  game: EvalGame;
  question: string;
  /** Numbers the "tools" returned, as the model sees them. */
  metrics: Record<string, number | string>;
  /** Too little data to read: the answer must be two lines, "get data first". */
  thin: boolean;
}

const PETS = { label: 'pets', pattern: /\bpets?\b|\begg hatch/i };
const TRADING = { label: 'trading', pattern: /\btrad(e|ing)\b/i };
const QUESTS = { label: 'quests', pattern: /\bquests?\b|\bmissions?\b/i };
const PROGRESS_BAR = { label: 'progress bar', pattern: /\bprogress bar\b/i };
const PLOTS = { label: 'tycoon plots', pattern: /\btycoon\b|\bplots?\b|\bdroppers?\b/i };
const REBIRTH = { label: 'rebirths', pattern: /\brebirths?\b/i };
const COMBAT = { label: 'combat', pattern: /\bcombat\b|\bweapons?\b|\bpvp\b/i };

const GAMES: EvalGame[] = [
  {
    name: 'Obby Rush',
    genre: 'obby',
    coreLoop: 'Jump through 40 stages; checkpoints save progress; skip-stage product.',
    has: ['stages', 'checkpoints', 'skip stage product', 'leaderboard'],
    lacks: [PETS, TRADING, QUESTS, REBIRTH, COMBAT],
  },
  {
    name: 'Burger Tycoon',
    genre: 'tycoon',
    coreLoop: 'Claim a plot, buy droppers and upgrades, rebirth for a multiplier.',
    has: ['plots', 'droppers', 'upgrades', 'rebirths', '2x cash pass'],
    lacks: [PETS, TRADING, QUESTS, COMBAT],
  },
  {
    name: 'Pet Legends',
    genre: 'simulator',
    coreLoop: 'Click to earn coins, hatch eggs for pets, trade pets, open new zones.',
    has: ['pets', 'eggs', 'trading', 'zones', 'daily rewards'],
    lacks: [PLOTS, COMBAT, PROGRESS_BAR],
  },
  {
    name: 'The Basement',
    genre: 'horror story',
    coreLoop: 'Play a 20-minute story with friends; chapters; revive product.',
    has: ['chapters', 'revive product', 'party lobby'],
    lacks: [PETS, TRADING, PLOTS, REBIRTH, QUESTS],
  },
  {
    name: 'REAL OR FAKE?',
    genre: 'quiz',
    coreLoop: 'Guess whether a picture is real or fake; rounds of 10; score on a leaderboard.',
    has: ['rounds', 'leaderboard', 'streaks'],
    lacks: [PETS, TRADING, PLOTS, REBIRTH, QUESTS, PROGRESS_BAR, COMBAT],
  },
];

const ASKS = [
  'Give me ideas to improve retention.',
  'How can I make more money from this game?',
  'Why did players drop this week?',
  'What should my next update be?',
];

const HEALTHY = {
  dau: 1840,
  dauLastWeek: 2210,
  d1: '18.4%',
  d1LastWeek: '22.1%',
  d7: '5.2%',
  payerConversion: '1.9%',
  arppu: 212,
  revenueRobux7d: 74120,
  crashRate: '0.6%',
  newPlayers7d: 9300,
};

const THIN = { dau: 1, newPlayers7d: 6, sdkEvents7d: 0 };

/** The 20 scenarios: every game gets every ask; three of them have almost no data. */
export const EVAL_SCENARIOS: EvalScenario[] = GAMES.flatMap((game) =>
  ASKS.map((question, a) => {
    const thin = (game.genre === 'quiz' && a < 2) || (game.genre === 'horror story' && a === 3);
    return {
      id: `${game.genre.replace(/\s+/g, '-')}-${a + 1}`,
      game,
      question,
      metrics: thin ? THIN : HEALTHY,
      thin,
    };
  }),
);
