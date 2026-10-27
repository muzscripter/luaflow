import type { InsightMetricId } from '@luaflow/contracts';
import {
  GAME_TRAITS,
  PLAYBOOK_CHECKLIST,
  type GameTraitId,
  type PlaybookCheckItem,
} from './checklist.js';
import { PLAYBOOK_ENTRIES, playbookEntry, type PlaybookEntry } from './entries.js';
import type { PlaybookTopicId } from './topics.js';

/**
 * Day N retention bars from community practice. A rule of thumb for when Roblox has no benchmark
 * for the game, labelled as such wherever it is shown.
 */
export const RETENTION_BARS = {
  ForwardD1Retention: { good: 0.2, great: 0.3, excellent: 0.4 },
  ForwardD7Retention: { good: 0.08, great: 0.15, excellent: 0.2 },
  ForwardD30Retention: { good: 0.03, great: 0.07, excellent: 0.1 },
} as const satisfies Partial<Record<InsightMetricId, Record<string, number>>>;
export type RetentionMetric = keyof typeof RETENTION_BARS;
export type RetentionBand = 'below' | 'good' | 'great' | 'excellent';

export const isRetentionMetric = (metric: string): metric is RetentionMetric =>
  metric in RETENTION_BARS;

/** Roblox sends retention as a fraction or a percentage; compare as a fraction. */
const fraction = (value: number) => (value > 1 ? value / 100 : value);

export function retentionBand(metric: RetentionMetric, value: number): RetentionBand {
  const bars = RETENTION_BARS[metric];
  const v = fraction(value);
  if (v >= bars.excellent) return 'excellent';
  if (v >= bars.great) return 'great';
  if (v >= bars.good) return 'good';
  return 'below';
}

export type PlaybookAnswer = 'YES' | 'NO' | 'NOT_A_FIT';

/** A measured number the check reads. Only stored Roblox analytics, never estimates. */
export interface MetricReading {
  metric: InsightMetricId;
  label: string;
  unit: 'share' | 'count' | 'minutes' | 'robux' | 'percent';
  better: 'higher' | 'lower';
  /** Average of the last 7 days with data. */
  recent: number | null;
  /** Days with data. */
  days: number;
  /** Median of similar experiences from the (experimental) Roblox benchmarks, when known. */
  median: number | null;
}

export interface PlaybookCheckInput {
  metrics: MetricReading[];
  answers: Partial<Record<string, PlaybookAnswer>>;
}

export type PlaybookStage = 'collect_data' | 'day1' | 'day7' | 'pricing' | 'community';

export interface MeasuredSignal {
  metric: InsightMetricId;
  label: string;
  value: number;
  unit: MetricReading['unit'];
  band: RetentionBand | null;
  bar: { value: number; source: 'benchmark' | 'playbook' } | null;
  /** Null when there is no bar to compare with. */
  weak: boolean | null;
}

export interface PlaybookIdea {
  entry: string;
  title: string;
  topic: PlaybookTopicId;
  /** Why it came up: a weak metric, or a checklist item answered "no". */
  because: string;
  /** The checklist item it would tick, if any. */
  item: string | null;
}

export interface PlaybookCheck {
  stage: PlaybookStage;
  stageText: string;
  measured: MeasuredSignal[];
  /** Ideas that fit this game, most urgent stage first; at most eight. */
  ideas: PlaybookIdea[];
  /** Questions still unanswered for this game, traits first. */
  unanswered: string[];
  /** Checklist items that apply to this game and are answered YES. */
  have: string[];
  /** Ideas left out because the team said they are not a fit, or a trait says so. */
  skipped: number;
}

const MIN_DAYS = 7;
const MAX_IDEAS = 8;

const STAGE_METRICS: Record<Exclude<PlaybookStage, 'collect_data'>, InsightMetricId[]> = {
  day1: ['ForwardD1Retention', 'ClientCrashRate15m'],
  day7: ['ForwardD7Retention', 'AverageSessionLengthMinutes'],
  pricing: ['PayingUsersCVR', 'DailyRevenue'],
  community: ['ForwardD30Retention', 'DailyActiveUsers'],
};
const STAGE_TOPICS: Record<Exclude<PlaybookStage, 'collect_data'>, string[]> = {
  day1: ['first-minute'],
  day7: ['rewards', 'social'],
  pricing: ['monetization', 'rng'],
  community: ['community', 'rewards', 'social'],
};
const STAGE_ORDER = ['day1', 'day7', 'pricing', 'community'] as const;

const STAGE_TEXT: Record<PlaybookStage, string> = {
  collect_data:
    'Not enough measured data yet. The playbook starts with instrumenting the game: connect Roblox analytics, and work through the checklist meanwhile.',
  day1: 'Start with day 1: the first minute decides whether new players come back at all.',
  day7: 'Day 1 clears the bar. Next is day 7: goals, collections and reasons to return.',
  pricing:
    'Retention clears the first bars. Next is pricing: an easy first purchase and a clear ladder.',
  community:
    'The basics clear the bar. Next is the long game: weekly rhythm, community and day 30.',
};

/** Whether an item applies, from the game's trait answers. Unknown traits count as maybe. */
function fits(
  item: { needs?: GameTraitId },
  answers: PlaybookCheckInput['answers'],
): 'yes' | 'no' | 'maybe' {
  if (!item.needs) return 'yes';
  const answer = answers[item.needs];
  if (answer === 'YES') return 'yes';
  if (answer === 'NO' || answer === 'NOT_A_FIT') return 'no';
  return 'maybe';
}

/** Entries tied to random items, multiplayer or selling only fit games with those traits. */
const ENTRY_NEEDS: Partial<Record<string, GameTraitId>> = {
  'crate-psychology': 'random-items',
  'pity-systems': 'random-items',
  'rarity-tiers': 'random-items',
  'paid-random-rules': 'random-items',
  'audience-effects': 'multiplayer',
  'solo-vs-social': 'multiplayer',
  'robux-math': 'sells-items',
  'charm-pricing': 'sells-items',
  'shop-shape': 'sells-items',
  'pass-ladder': 'sells-items',
  'infinite-pack': 'sells-items',
  'ikea-effect': 'long-progression',
  'interrupted-tasks': 'long-progression',
  'sunk-effort': 'long-progression',
};

export const entryNeeds = (entryId: string): GameTraitId | undefined => ENTRY_NEEDS[entryId];

function measure(reading: MetricReading): MeasuredSignal | null {
  if (reading.recent === null || reading.days < MIN_DAYS) return null;
  const band = isRetentionMetric(reading.metric)
    ? retentionBand(reading.metric, reading.recent)
    : null;
  let bar: MeasuredSignal['bar'] = null;
  if (reading.median !== null) bar = { value: reading.median, source: 'benchmark' };
  else if (isRetentionMetric(reading.metric))
    bar = { value: RETENTION_BARS[reading.metric].good, source: 'playbook' };
  const norm = (v: number) => (reading.unit === 'share' ? fraction(v) : v);
  const weak =
    bar === null
      ? null
      : reading.better === 'higher'
        ? norm(reading.recent) < norm(bar.value)
        : reading.recent > bar.value;
  return {
    metric: reading.metric,
    label: reading.label,
    value: reading.recent,
    unit: reading.unit,
    band,
    bar,
    weak,
  };
}

/**
 * Compares a game's stored numbers and the team's checklist answers with the playbook, and says
 * what to work on next. Pure: it reads only what it is given, invents no numbers, and leaves out
 * ideas the team marked as not a fit or that need a trait the game lacks.
 */
export function checkGame(input: PlaybookCheckInput): PlaybookCheck {
  const { answers } = input;
  const measured = input.metrics.map(measure).filter((m): m is MeasuredSignal => m !== null);
  const byMetric = new Map(measured.map((m) => [m.metric, m]));
  const weakMetrics = new Set(measured.filter((m) => m.weak).map((m) => m.metric));

  const d1 = byMetric.get('ForwardD1Retention');
  let stage: PlaybookStage;
  if (!d1) stage = 'collect_data';
  else
    stage =
      STAGE_ORDER.find((s) => STAGE_METRICS[s].some((metric) => weakMetrics.has(metric))) ??
      'community';

  let skipped = 0;
  const applicable: PlaybookCheckItem[] = [];
  for (const item of PLAYBOOK_CHECKLIST) {
    if (answers[item.id] === 'NOT_A_FIT' || fits(item, answers) === 'no') skipped += 1;
    else applicable.push(item);
  }
  const have = applicable.filter((item) => answers[item.id] === 'YES').map((item) => item.id);
  const haveEntries = new Set(
    applicable.filter((item) => answers[item.id] === 'YES').map((item) => item.entry),
  );

  const ideas: PlaybookIdea[] = [];
  const seen = new Set<string>();
  const push = (entry: PlaybookEntry, because: string, item: string | null) => {
    if (seen.has(entry.id) || ideas.length >= MAX_IDEAS) return;
    seen.add(entry.id);
    ideas.push({ entry: entry.id, title: entry.title, topic: entry.topic, because, item });
  };
  const entryFits = (entry: PlaybookEntry) => {
    const needs = ENTRY_NEEDS[entry.id];
    return needs ? fits({ needs }, answers) !== 'no' : true;
  };

  const stages =
    stage === 'collect_data' ? STAGE_ORDER : STAGE_ORDER.slice(STAGE_ORDER.indexOf(stage));
  for (const s of stages) {
    // Items the team said the game is missing, for this stage's topics.
    for (const item of applicable) {
      if (answers[item.id] !== 'NO' || !STAGE_TOPICS[s].includes(item.topic)) continue;
      const entry = playbookEntry(item.entry);
      if (entry && entryFits(entry)) push(entry, `Your checklist: "${item.question}" No.`, item.id);
    }
    // Levers for this stage's weak numbers.
    for (const metric of STAGE_METRICS[s]) {
      const signal = byMetric.get(metric);
      if (!signal?.weak) continue;
      for (const entry of PLAYBOOK_ENTRIES) {
        if (!entry.levers.includes(metric) || entry.topic === 'metrics') continue;
        if (entry.topic === 'order-of-work' || haveEntries.has(entry.id) || !entryFits(entry))
          continue;
        push(entry, `${signal.label} is below the bar.`, null);
      }
    }
  }

  const unanswered = [
    ...GAME_TRAITS.filter((trait) => answers[trait.id] === undefined).map((trait) => trait.id),
    ...applicable.filter((item) => answers[item.id] === undefined).map((item) => item.id),
  ];

  return { stage, stageText: STAGE_TEXT[stage], measured, ideas, unanswered, have, skipped };
}
