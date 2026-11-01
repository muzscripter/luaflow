import type { InsightMetricId } from '@luaflow/contracts';
import type { MeasuredSignal, PlaybookAnswer, PlaybookIdea } from './check.js';
import { entryNeeds } from './check.js';
import { checklistItem, GAME_TRAITS } from './checklist.js';
import { PLAYBOOK_ENTRIES, playbookRef } from './entries.js';
import { experimentTemplate } from './experiments.js';

/**
 * The analyst's first pass on a question about a game ("why don't players come back", "my shop
 * doesn't sell", "did the update work"): what kind of question it is, which numbers answer it,
 * how far each is from its bar (with the arithmetic shown), the playbook causes that fit this
 * game, and which further checks are worth running. Pure and deterministic, so the same check
 * and question always give the same answer and every run can be kept and judged later.
 * It invents no numbers: a metric it was not given is listed as missing, never guessed.
 */

/** Bump when the rules below change, so kept analyses can be compared rule set by rule set. */
export const DIAGNOSE_RULES_VERSION = 1;

export const DIAGNOSE_KINDS = [
  'drop',
  'retention',
  'onboarding',
  'monetization',
  'engagement',
  'stability',
  'update',
  'audience',
  'growth',
  'general',
] as const;
export type DiagnoseKind = (typeof DIAGNOSE_KINDS)[number];

/** Further analyses the caller can run; each one answers a part the check alone cannot. */
export type DiagnoseCheck =
  | 'anomalies'
  | 'release_impact'
  | 'market'
  | 'breakdown'
  | 'funnel'
  | 'feedback'
  | 'studio_scripts'
  | 'ad_readiness';

interface KindRule {
  label: string;
  metrics: InsightMetricId[];
  topics: string[];
  checks: DiagnoseCheck[];
  words: RegExp;
}

const KINDS: Record<Exclude<DiagnoseKind, 'general'>, KindRule> = {
  drop: {
    label: 'a drop in players',
    metrics: [
      'DailyActiveUsers',
      'PeakConcurrentPlayers',
      'ForwardD1Retention',
      'ClientCrashRate15m',
      'AverageSessionLengthMinutes',
    ],
    topics: ['first-minute', 'rewards', 'social'],
    checks: ['anomalies', 'release_impact', 'market', 'breakdown', 'feedback'],
    words:
      /\b(drop(ped|ping|s)?|declin\w*|falling|fell|fewer|losing|lost (players|ccu)|dying|dead game|down (a lot|by|from)|less players|ccu (is )?down|went down)\b/,
  },
  retention: {
    label: 'players not coming back',
    metrics: [
      'ForwardD1Retention',
      'ForwardD7Retention',
      'ForwardD30Retention',
      'AverageSessionLengthMinutes',
    ],
    topics: ['first-minute', 'rewards', 'social', 'community'],
    checks: ['anomalies', 'funnel', 'feedback', 'studio_scripts'],
    words:
      /\b(come back|coming back|return(ing)?|retention|retain|d1|d7|d30|day ?(1|7|30)|churn|quit(ting)?|leav(e|es|ing)|stay(ing)?|don'?t play again)\b/,
  },
  onboarding: {
    label: 'the first minute for new players',
    metrics: ['ForwardD1Retention', 'ClientCrashRate15m', 'AverageSessionLengthMinutes'],
    topics: ['first-minute'],
    checks: ['funnel', 'studio_scripts', 'feedback'],
    words: /\b(new players?|first (minute|time|session)|tutorial|onboard\w*|spawn|confus\w*)\b/,
  },
  monetization: {
    label: 'sales and the shop',
    metrics: ['PayingUsersCVR', 'DailyRevenue', 'ForwardD1Retention'],
    topics: ['monetization', 'rng'],
    checks: ['funnel', 'studio_scripts', 'feedback'],
    words:
      /\b(shop|store|sell(s|ing)?|sales?|buy(s|ing)?|purchas\w*|robux|revenue|money|monetiz\w*|gamepass\w*|game pass\w*|dev(eloper)? products?|price\w*|pricing|spend\w*|pay(ing|ers?)?|earn\w*)\b/,
  },
  engagement: {
    label: 'how long players stay in a session',
    metrics: ['AverageSessionLengthMinutes', 'AveragePlayTimeMinutesPerDAU', 'ForwardD7Retention'],
    topics: ['rewards', 'social'],
    checks: ['feedback', 'studio_scripts'],
    words:
      /\b(session( length)?s?|playtime|play time|bor(ed|ing)|short sessions?|engag\w*|grind\w*|nothing to do)\b/,
  },
  stability: {
    label: 'crashes and bugs',
    metrics: ['ClientCrashRate15m'],
    topics: [],
    checks: ['anomalies', 'studio_scripts', 'release_impact', 'feedback'],
    words:
      /\b(crash\w*|lag\w*|bug(s|gy)?|errors?|broken|freez\w*|fps|frame ?rate|memory|disconnect\w*)\b/,
  },
  update: {
    label: 'whether an update worked',
    metrics: [
      'DailyActiveUsers',
      'ForwardD1Retention',
      'AverageSessionLengthMinutes',
      'PayingUsersCVR',
      'ClientCrashRate15m',
    ],
    topics: [],
    checks: ['release_impact', 'anomalies', 'feedback'],
    words:
      /\b(updat\w*|releas\w*|patch\w*|shipped|new version|last version|did (it|that) work|is (it|that) working|working\?)\b/,
  },
  audience: {
    label: 'who plays and where they come from',
    metrics: ['DailyActiveUsers', 'ForwardD1Retention'],
    topics: ['social', 'community'],
    checks: ['breakdown', 'market', 'ad_readiness'],
    words:
      /\b(audience|demographic\w*|who plays|countr(y|ies)|platforms?|mobile|console|pc players|tablet|shift\w*|target\w*|age group)\b/,
  },
  growth: {
    label: 'getting more players',
    metrics: ['DailyActiveUsers', 'ForwardD1Retention', 'PeakConcurrentPlayers'],
    topics: ['community', 'social'],
    checks: ['market', 'ad_readiness', 'breakdown'],
    words:
      /\b(grow\w*|more players|get players|visits|ads?|advertis\w*|sponsor\w*|discover\w*|recommend\w*|algorithm|front ?page|trending|competitors?)\b/,
  },
};

const ALL_METRICS: InsightMetricId[] = [
  'DailyActiveUsers',
  'ForwardD1Retention',
  'ForwardD7Retention',
  'ForwardD30Retention',
  'AverageSessionLengthMinutes',
  'ClientCrashRate15m',
  'PayingUsersCVR',
  'DailyRevenue',
];

/** Kinds a question is about, most specific first; "general" when nothing matches. */
export function classifyQuestion(question: string): DiagnoseKind[] {
  const text = question.toLowerCase();
  const found = (Object.keys(KINDS) as (keyof typeof KINDS)[]).filter((kind) =>
    KINDS[kind].words.test(text),
  );
  // "players dropped after the update" is about the update first.
  if (found.includes('update') && found.includes('drop')) {
    return ['update', ...found.filter((kind) => kind !== 'update')];
  }
  return found.length > 0 ? found : ['general'];
}

export interface DiagnoseReading {
  metric: InsightMetricId;
  label: string;
  value: number;
  /** The value as a person reads it ("14.0%", "6.2 min"). */
  shown: string;
  bar: { value: number; shown: string; source: 'benchmark' | 'playbook' } | null;
  verdict: 'below_bar' | 'meets_bar' | 'no_bar';
  /** How far from the bar: in points for shares and percents, in units otherwise. */
  gap: { absolute: number; relative: number } | null;
  /** The arithmetic in one sentence, to quote as given. */
  math: string;
}

export interface DiagnoseCause {
  entry: string;
  title: string;
  topic: string;
  ref: string;
  because: string;
  /** Whether a remote config A/B test template exists for it. */
  testable: boolean;
}

export interface Diagnosis {
  rulesVersion: number;
  question: string;
  kinds: DiagnoseKind[];
  about: string;
  readings: DiagnoseReading[];
  /** Metrics this kind of question needs that the game has no measured value for. */
  missing: InsightMetricId[];
  /** Something earlier in the order of work that should come first, when there is one. */
  firstFix: string | null;
  causes: DiagnoseCause[];
  /** Further analyses worth running for this question, in order. */
  checks: DiagnoseCheck[];
  /** Checklist questions for the team that would sharpen the answer. */
  askTeam: { id: string; question: string }[];
}

export interface DiagnoseInput {
  measured: readonly MeasuredSignal[];
  ideas: readonly Pick<PlaybookIdea, 'entry' | 'title' | 'because'>[] &
    readonly { topic: string }[];
  /** The team's answers; without them only the check's own ideas are trait-filtered. */
  answers?: Partial<Record<string, PlaybookAnswer>>;
  unanswered: readonly string[];
  have: readonly string[];
}

const MAX_CAUSES = 5;
/** A trait answer only sharpens questions on the topic it gates. */
const TRAIT_TOPIC: Record<(typeof GAME_TRAITS)[number]['id'], string> = {
  'random-items': 'rng',
  multiplayer: 'social',
  'sells-items': 'monetization',
  'long-progression': 'rewards',
};
const MAX_ASK = 3;

const fraction = (value: number) => (value > 1 ? value / 100 : value);
const round = (value: number, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

function show(value: number, unit: MeasuredSignal['unit']): string {
  switch (unit) {
    case 'share':
      return `${(fraction(value) * 100).toFixed(1)}%`;
    case 'percent':
      return `${value.toFixed(2)}%`;
    case 'minutes':
      return `${value.toFixed(1)} min`;
    case 'robux':
      return `${Math.round(value).toLocaleString('en-US')} Robux`;
    default:
      return Math.round(value).toLocaleString('en-US');
  }
}

const LOWER_IS_BETTER = new Set<InsightMetricId>(['ClientCrashRate15m']);

export function readSignal(signal: MeasuredSignal): DiagnoseReading {
  const shown = show(signal.value, signal.unit);
  if (!signal.bar) {
    return {
      metric: signal.metric,
      label: signal.label,
      value: signal.value,
      shown,
      bar: null,
      verdict: 'no_bar',
      gap: null,
      math: `${signal.label} is ${shown}; there is no benchmark or playbook bar to compare it with.`,
    };
  }
  const isShare = signal.unit === 'share';
  const value = isShare ? fraction(signal.value) : signal.value;
  const bar = isShare ? fraction(signal.bar.value) : signal.bar.value;
  const lowerBetter = LOWER_IS_BETTER.has(signal.metric);
  const below = signal.weak ?? (lowerBetter ? value > bar : value < bar);
  // Points for shares (14% vs 20% is 6 points), units for everything else.
  const scale = isShare ? 100 : 1;
  const absolute = round(Math.abs(bar - value) * scale, 2);
  const relative = bar === 0 ? 0 : round(Math.abs(bar - value) / bar, 3);
  const barShown = show(signal.bar.value, signal.unit);
  const source =
    signal.bar.source === 'benchmark'
      ? 'the Roblox benchmark for similar games'
      : 'the playbook rule of thumb (not a Roblox benchmark)';
  const unitWord = isShare || signal.unit === 'percent' ? ' points' : '';
  const absShown =
    isShare || signal.unit === 'percent' ? absolute.toFixed(1) : show(absolute, signal.unit);
  const direction = lowerBetter ? (below ? 'over' : 'under') : below ? 'short of' : 'above';
  const math = `${signal.label} is ${shown} against ${barShown} (${source}): ${absShown}${unitWord} ${direction} the bar, ${Math.round(relative * 100)}% ${lowerBetter ? (below ? 'too high' : 'better') : below ? 'below' : 'above'} it.`;
  return {
    metric: signal.metric,
    label: signal.label,
    value: signal.value,
    shown,
    bar: { value: signal.bar.value, shown: barShown, source: signal.bar.source },
    verdict: below ? 'below_bar' : 'meets_bar',
    gap: { absolute, relative },
    math,
  };
}

function rulesFor(kinds: DiagnoseKind[]) {
  const picked = kinds.filter((k): k is keyof typeof KINDS => k !== 'general').map((k) => KINDS[k]);
  if (picked.length === 0) {
    return {
      about: 'how the game is doing overall',
      metrics: ALL_METRICS,
      topics: null as string[] | null,
      checks: ['anomalies', 'release_impact', 'market', 'feedback'] as DiagnoseCheck[],
    };
  }
  const uniq = <T>(lists: T[][]) => [...new Set(lists.flat())];
  return {
    about: picked.map((rule) => rule.label).join(', then '),
    metrics: uniq(picked.map((rule) => rule.metrics)),
    topics: uniq(picked.map((rule) => rule.topics)),
    checks: uniq(picked.map((rule) => rule.checks)),
  };
}

/**
 * Reads a game's playbook check through one question. Causes come first from the check's own
 * ideas on the question's topics (the team's "no" answers and weak numbers), then from playbook
 * entries that move a weak number the question is about, skipping anything the game already has
 * or that needs a trait it lacks.
 */
export function diagnose(
  input: DiagnoseInput,
  question: string,
  kinds?: DiagnoseKind[],
): Diagnosis {
  const asked = kinds && kinds.length > 0 ? kinds : classifyQuestion(question);
  const rules = rulesFor(asked);
  const byMetric = new Map(input.measured.map((signal) => [signal.metric, signal]));
  const readings = rules.metrics
    .map((metric) => byMetric.get(metric))
    .filter((signal): signal is MeasuredSignal => signal !== undefined)
    .map(readSignal);
  const missing = rules.metrics.filter((metric) => !byMetric.has(metric));
  const weak = new Set(readings.filter((r) => r.verdict === 'below_bar').map((r) => r.metric));

  // Order of work: a shop or a session cannot fix players who crash or leave in the first minute.
  let firstFix: string | null = null;
  const crash = byMetric.get('ClientCrashRate15m');
  const d1 = byMetric.get('ForwardD1Retention');
  const later = asked.some((k) => ['monetization', 'engagement', 'growth', 'audience'].includes(k));
  if (crash?.weak && !asked.includes('stability')) {
    firstFix = `Crashes come first: ${readSignal(crash).math} Players who crash leave before any other change can reach them.`;
  } else if (d1?.weak && later) {
    firstFix = `Day 1 comes first: ${readSignal(d1).math} Most new players leave before they reach the shop or a long session, so a test there now measures few players; fix the first minute, then come back to this.`;
  }

  const haveEntries = new Set(
    input.have.map((id) => checklistItem(id)?.entry).filter((e): e is string => Boolean(e)),
  );
  const fitsGame = (entryId: string) => {
    const needs = entryNeeds(entryId);
    if (!needs) return true;
    const answer = input.answers?.[needs];
    return answer !== 'NO' && answer !== 'NOT_A_FIT';
  };
  const causes: DiagnoseCause[] = [];
  const seen = new Set<string>();
  const push = (cause: Omit<DiagnoseCause, 'ref' | 'testable'>) => {
    if (seen.has(cause.entry) || causes.length >= MAX_CAUSES) return;
    seen.add(cause.entry);
    causes.push({
      ...cause,
      ref: playbookRef(cause.entry),
      testable: experimentTemplate(cause.entry) !== undefined,
    });
  };
  const onTopic = (topic: string) => rules.topics === null || rules.topics.includes(topic);
  for (const idea of input.ideas) {
    if (onTopic(idea.topic))
      push({ entry: idea.entry, title: idea.title, topic: idea.topic, because: idea.because });
  }
  for (const reading of readings) {
    if (!weak.has(reading.metric)) continue;
    for (const entry of PLAYBOOK_ENTRIES) {
      if (!entry.levers.includes(reading.metric) || !onTopic(entry.topic)) continue;
      if (entry.topic === 'metrics' || entry.topic === 'order-of-work') continue;
      if (haveEntries.has(entry.id) || !fitsGame(entry.id)) continue;
      push({ entry: entry.id, title: entry.title, topic: entry.topic, because: reading.math });
    }
  }

  const checks = [...rules.checks];
  if (missing.length > 0 && !checks.includes('funnel')) checks.push('funnel');

  const askTeam: Diagnosis['askTeam'] = [];
  for (const id of input.unanswered) {
    if (askTeam.length >= MAX_ASK) break;
    const trait = GAME_TRAITS.find((t) => t.id === id);
    const item = trait ? null : checklistItem(id);
    const topic = trait ? TRAIT_TOPIC[trait.id] : item?.topic;
    const text = trait?.question ?? item?.question;
    if (topic && text && onTopic(topic)) askTeam.push({ id, question: text });
  }

  return {
    rulesVersion: DIAGNOSE_RULES_VERSION,
    question: question.trim().slice(0, 500),
    kinds: asked,
    about: rules.about,
    readings,
    missing,
    firstFix,
    causes,
    checks,
    askTeam,
  };
}
