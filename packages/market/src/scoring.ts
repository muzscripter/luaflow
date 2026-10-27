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
}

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
  if (s.avg7 === null || s.prior7 === null) return null;
  const confidence = clamp01((s.coverage7 ?? 0) / MIN_COVERAGE);
  if (confidence < 0.5 || Math.max(s.avg7, s.prior7) < SMALL_FLOOR) return null;
  // log(3) ≈ tripling in a week scores full marks.
  const growth = clamp01(growthScore(s.avg7, s.prior7) / Math.log(3));
  const day = s.avg1 !== null && s.prior1 !== null ? growthScore(s.avg1, s.prior1) : null;
  const acceleration = day === null ? 0 : clamp01(day / Math.log(1.5));
  // 100k average players scores no headroom; 50 scores nearly full.
  const headroom = clamp01(1 - Math.log10(Math.max(1, s.avg7)) / 5);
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
  const direction = s.avg7 >= s.prior7 ? 1 : 0.4;
  return { score: Math.round(raw * direction * confidence * 1000) / 10, confidence, parts };
}

/** Momentum class from week-over-week and day-over-day changes. Null without a comparable week. */
export function momentumOf(s: Signals): Momentum | null {
  if (s.avg7 === null || s.prior7 === null || (s.coverage7 ?? 0) < MIN_COVERAGE / 2) return null;
  const size = Math.max(s.avg7, s.prior7);
  if (size < SMALL_FLOOR) return null;
  const week = percentChange(s.avg7, s.prior7) ?? 0;
  const day = percentChange(s.avg1, s.prior1);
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
