/** Growth scoring for Market. See docs/research/MARKET_DATA_SOURCES.md section 6. */

export type Tier = 'HOT' | 'WARM' | 'COLD' | 'DORMANT';

const MINUTE = 60_000;
export const TIER_INTERVAL_MS: Record<Tier, number> = {
  HOT: 10 * MINUTE,
  WARM: 30 * MINUTE,
  COLD: 180 * MINUTE,
  DORMANT: 24 * 60 * MINUTE,
};

/** Averages use 3-hour buckets, so a hot game's extra samples do not outweigh a cold one's. */
export const BUCKET_HOURS = 3;
export const BUCKETS_PER_WEEK = (7 * 24) / BUCKET_HOURS;
/** A window counts only when at least this share of its buckets has a sample. */
export const MIN_COVERAGE = 0.7;
/** Shrink constant: stops 2 → 20 players from outranking 20k → 40k. */
export const SHRINK = 50;
export const RISING_FLOOR = 100;
export const SMALL_FLOOR = 25;

export function tierFor(input: {
  avg7: number | null;
  inChartToday: boolean;
  trackedForDays: number;
}): Tier {
  if (input.inChartToday) return 'HOT';
  const avg = input.avg7;
  if (avg === null) return 'COLD';
  if (avg >= 1000) return 'HOT';
  if (avg >= 100) return 'WARM';
  if (avg >= 10 || input.trackedForDays < 14) return 'COLD';
  return 'DORMANT';
}

/** Next sample time with ±20% jitter so batches spread out instead of arriving together. */
export function nextSampleAt(now: Date, tier: Tier, random: () => number = Math.random): Date {
  const interval = TIER_INTERVAL_MS[tier];
  return new Date(now.getTime() + interval * (0.8 + 0.4 * random()));
}

export function growthScore(current: number, prior: number): number {
  return Math.log((current + SHRINK) / (prior + SHRINK));
}

/** Plain percent change, null when there is nothing to compare against. */
export function percentChange(current: number | null, prior: number | null): number | null {
  if (current === null || prior === null || prior <= 0) return null;
  return (current - prior) / prior;
}

export function likeRatio(up: number | null, down: number | null): number | null {
  if (up === null || down === null || up + down === 0) return null;
  return up / (up + down);
}

/** Coefficient of variation of daily averages; null with fewer than 7 days. */
export function volatility(dailyAverages: readonly number[]): number | null {
  if (dailyAverages.length < 7) return null;
  const mean = dailyAverages.reduce((a, b) => a + b, 0) / dailyAverages.length;
  if (mean <= 0) return null;
  const variance =
    dailyAverages.reduce((sum, v) => sum + (v - mean) ** 2, 0) / dailyAverages.length;
  return Math.sqrt(variance) / mean;
}

export interface Scored {
  avg7: number | null;
  prior7: number | null;
  coverage7: number | null;
}

/** Which size band a game is ranked in for "rising", or null when it is not ranked. */
export function risingBand(s: Scored): 'rising' | 'small-rising' | null {
  if (s.avg7 === null || s.prior7 === null || (s.coverage7 ?? 0) < MIN_COVERAGE) return null;
  if (s.avg7 <= s.prior7) return null;
  const size = Math.max(s.avg7, s.prior7);
  if (size >= RISING_FLOOR) return 'rising';
  if (size >= SMALL_FLOOR) return 'small-rising';
  return null;
}

/** Day-over-day stand-in for risingBand while there is not a comparable week yet. */
export function risingBandDaily(s: {
  avg1: number | null;
  prior1: number | null;
}): 'rising' | 'small-rising' | null {
  if (s.avg1 === null || s.prior1 === null || s.avg1 <= s.prior1) return null;
  const size = Math.max(s.avg1, s.prior1);
  if (size >= RISING_FLOOR) return 'rising';
  if (size >= SMALL_FLOOR) return 'small-rising';
  return null;
}

/** Which comparison a growth number rests on: this week vs last, or today vs yesterday. */
export type GrowthBasis = '7d' | '24h';

/** Mega games (defaults; MARKET_MEGA_TOP and MARKET_MEGA_AVG override): left out of trends. */
export const MEGA_TOP = 100;
export const MEGA_AVG = 20_000;

/**
 * The weekly average at or above which a game counts as mega: the smaller of the top-N cutoff
 * (`nthAvg7`, the Nth largest weekly average, null with fewer games) and the absolute floor.
 */
export function megaThreshold(nthAvg7: number | null, floor = MEGA_AVG): number {
  return Math.min(nthAvg7 ?? Infinity, floor);
}

export type TrendStage = 'emerging' | 'growing' | 'peaking' | 'dying';

/**
 * The stage of a theme from its daily player totals (oldest first), computed, never guessed:
 * dying when the week fell, peaking when the last three days were flat or it is slipping off its
 * high, emerging when the rise began in the last week, otherwise growing.
 */
export function trendStage(series: readonly number[]): TrendStage | null {
  if (series.length < 3) return null;
  const last = series.at(-1) ?? 0;
  const weekAgo = series[Math.max(0, series.length - 8)] ?? 0;
  const yesterday = series.at(-2) ?? 0;
  const high = Math.max(...series);
  const week = percentChange(last, weekAgo) ?? 0;
  const day = percentChange(last, yesterday) ?? 0;
  // Three days without real growth after a rise: the top of the curve.
  const recent = percentChange(last, series.at(-4) ?? last) ?? 0;
  if (week <= -0.15) return 'dying';
  if (week < 0.05 || recent < 0.03 || (high > 0 && last < high * 0.9 && day <= 0)) {
    return 'peaking';
  }
  const since = growthStart(series);
  return series.length - since <= 7 ? 'emerging' : 'growing';
}

/**
 * Index of the day the current rise began: the low point before the highest day, allowing
 * dips of up to 5% along the way. 0 when the series only grew.
 */
export function growthStart(series: readonly number[]): number {
  let peak = 0;
  series.forEach((v, i) => {
    if (v >= (series[peak] ?? 0)) peak = i;
  });
  let start = peak;
  while (start > 0 && (series[start - 1] ?? 0) <= (series[start] ?? 0) * 1.05) start--;
  // Walk forward off a flat floor to the last day before the climb.
  while (start < peak && (series[start + 1] ?? 0) <= (series[start] ?? 0)) start++;
  return start;
}

export type Momentum =
  'breakout' | 'accelerating' | 'emerging' | 'declining' | 'established' | 'steady';

/** What the opportunity score and momentum are computed from. All from our own readings. */
export interface Signals {
  avg1: number | null;
  prior1: number | null;
  avg7: number | null;
  prior7: number | null;
  coverage7: number | null;
  avg30: number | null;
  prior30: number | null;
  visits: number | null;
  visitsGain7: number | null;
  upVotes: number | null;
  downVotes: number | null;
  createdAt: Date | null;
}

export interface ScorePart {
  key: 'growth' | 'acceleration' | 'headroom' | 'freshness' | 'engagement' | 'visits';
  /** 0..1 before weighting. */
  value: number;
  weight: number;
}

export interface Opportunity {
  /** 0-100, already scaled by data confidence. */
  score: number;
  confidence: number;
  parts: ScorePart[];
  /** Which comparison the growth parts use: a week against the week before, or one day. */
  basis: '7d' | '24h';
}

/** Confidence of a score read from one day against the day before, with no comparable week. */
export const DAY_BASIS_CONFIDENCE = 0.5;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const DAY = 86_400_000;

/** Weights sum to 1. Growth dominates; headroom keeps already-huge games from topping the list. */
export const OPPORTUNITY_WEIGHTS = {
  growth: 0.35,
  acceleration: 0.15,
  headroom: 0.2,
  freshness: 0.1,
  engagement: 0.1,
  visits: 0.1,
} as const;

/**
 * An explainable 0-100 score for "worth studying before it is mainstream". Null when there is
 * not a comparable week of readings: no score is ever guessed.
 */
export function opportunityScore(s: Signals, now: Date): Opportunity | null {
  const weekConfidence =
    s.avg7 !== null && s.prior7 !== null ? clamp01((s.coverage7 ?? 0) / MIN_COVERAGE) : 0;
  const week =
    s.avg7 !== null && s.prior7 !== null && weekConfidence >= 0.5
      ? { current: s.avg7, prior: s.prior7 }
      : null;
  // Until a comparable week exists, a day against the day before stands in at half confidence.
  const day = s.avg1 !== null && s.prior1 !== null ? { current: s.avg1, prior: s.prior1 } : null;
  const used = week ?? day;
  if (!used || Math.max(used.current, used.prior) < SMALL_FLOOR) return null;
  const basis = week ? '7d' : '24h';
  const confidence = week ? weekConfidence : DAY_BASIS_CONFIDENCE;
  // log(3) ≈ tripling in a week scores full marks; for one day, doubling does.
  const growth = clamp01(
    growthScore(used.current, used.prior) / (week ? Math.log(3) : Math.log(2)),
  );
  const dayGrowth = week && day ? growthScore(day.current, day.prior) : null;
  const acceleration = dayGrowth === null ? 0 : clamp01(dayGrowth / Math.log(1.5));
  // 100k average players scores no headroom; 50 scores nearly full.
  const headroom = clamp01(1 - Math.log10(Math.max(1, used.current)) / 5);
  const ageDays = s.createdAt ? (now.getTime() - s.createdAt.getTime()) / DAY : null;
  const freshness = ageDays === null ? 0 : clamp01(1 - (ageDays - 60) / 300);
  const votes = (s.upVotes ?? 0) + (s.downVotes ?? 0);
  const like = votes >= 100 ? likeRatio(s.upVotes, s.downVotes) : null;
  const engagement = like === null ? 0 : clamp01((like - 0.7) / 0.25);
  const visitGrowth =
    s.visits !== null && s.visitsGain7 !== null && s.visits - s.visitsGain7 > 0
      ? s.visitsGain7 / (s.visits - s.visitsGain7)
      : null;
  const visits = visitGrowth === null ? 0 : clamp01(visitGrowth / 0.5);
  const values = { growth, acceleration, headroom, freshness, engagement, visits };
  const parts = (Object.keys(OPPORTUNITY_WEIGHTS) as ScorePart['key'][]).map((key) => ({
    key,
    value: values[key],
    weight: OPPORTUNITY_WEIGHTS[key],
  }));
  const raw = parts.reduce((sum, p) => sum + p.value * p.weight, 0);
  // Shrinking games score low whatever their size.
  const direction = used.current >= used.prior ? 1 : 0.4;
  return {
    score: Math.round(raw * direction * confidence * 1000) / 10,
    confidence,
    parts,
    basis,
  };
}

/**
 * Momentum class from week-over-week and day-over-day changes. Without a comparable week, one
 * day against the day before can only say emerging, declining or established. Null otherwise.
 */
export function momentumOf(s: Signals): Momentum | null {
  const day = percentChange(s.avg1, s.prior1);
  if (s.avg7 === null || s.prior7 === null || (s.coverage7 ?? 0) < MIN_COVERAGE / 2) {
    if (day === null || s.avg1 === null || s.prior1 === null) return null;
    if (Math.max(s.avg1, s.prior1) < SMALL_FLOOR) return null;
    if (day <= -0.3) return 'declining';
    if (s.avg1 >= 20_000) return 'established';
    if (day >= 0.2) return 'emerging';
    return null;
  }
  const size = Math.max(s.avg7, s.prior7);
  if (size < SMALL_FLOOR) return null;
  const week = percentChange(s.avg7, s.prior7) ?? 0;
  if (s.avg7 >= 300 && week >= 1.5) return 'breakout';
  if (week <= -0.2) return 'declining';
  if (week >= 0.1 && day !== null && day >= 0.1) return 'accelerating';
  if (week >= 0.2 && s.avg7 < 20_000) return 'emerging';
  if (s.avg7 >= 20_000) return 'established';
  return 'steady';
}

/** True when the first stored reading shows the game small and it has since grown a lot. */
export function foundEarly(input: {
  firstPlaying: number | null;
  firstSeenAt: Date;
  avg7: number | null;
  now: Date;
}): boolean {
  const { firstPlaying, avg7 } = input;
  if (firstPlaying === null || avg7 === null) return false;
  if (input.now.getTime() - input.firstSeenAt.getTime() < 3 * DAY) return false;
  return firstPlaying < 1000 && avg7 >= 100 && avg7 >= 3 * Math.max(firstPlaying, 10);
}
