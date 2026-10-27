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
