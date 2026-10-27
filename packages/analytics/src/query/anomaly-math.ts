import { median } from './funnel-math.js';

/** Scale that makes the MAD a consistent estimator of the standard deviation for normal data. */
export const MAD_SCALE = 1.4826;
/** Scale for the mean absolute deviation, used when more than half the history is identical. */
const MEAN_AD_SCALE = 1.2533;

export interface DetectionOptions {
  /** Trailing days compared against (the target day itself excluded). */
  windowDays: number;
  /** Fewer history points than this and the day is not scored. */
  minPoints: number;
  /** |z| at or above this is an anomaly. */
  threshold: number;
}

export const DEFAULT_DETECTION: DetectionOptions = {
  windowDays: 28,
  minPoints: 14,
  threshold: 3.5,
};

export interface DailyPoint {
  /** YYYY-MM-DD */
  day: string;
  value: number;
}

export interface Detection {
  day: string;
  value: number;
  expected: number;
  score: number;
  direction: 'up' | 'down';
}

/**
 * Robust z-score of `value` against `history`: (value - median) / (1.4826 * MAD). When the MAD
 * is zero it falls back to the scaled mean absolute deviation; when that is zero too (a flat
 * history) the value cannot be scored and null is returned.
 */
export function robustZ(
  value: number,
  history: readonly number[],
): { z: number; expected: number } | null {
  const expected = median(history);
  if (expected === null) return null;
  const mad = median(history.map((v) => Math.abs(v - expected))) ?? 0;
  if (mad > 0) return { z: (value - expected) / (MAD_SCALE * mad), expected };
  const meanAd = history.reduce((sum, v) => sum + Math.abs(v - expected), 0) / history.length;
  if (meanAd > 0) return { z: (value - expected) / (MEAN_AD_SCALE * meanAd), expected };
  return null;
}

const DAY_MS = 86_400_000;
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);

/** Scores one day of a daily series against the trailing window before it. */
export function detectDay(
  series: readonly DailyPoint[],
  targetDay: string,
  options: DetectionOptions = DEFAULT_DETECTION,
): Detection | null {
  const target = series.find((p) => p.day === targetDay);
  if (!target) return null;
  const t = dayNumber(targetDay);
  const history = series
    .filter((p) => {
      const d = dayNumber(p.day);
      return d < t && d >= t - options.windowDays;
    })
    .map((p) => p.value);
  if (history.length < options.minPoints) return null;
  const scored = robustZ(target.value, history);
  if (!scored || Math.abs(scored.z) < options.threshold) return null;
  return {
    day: targetDay,
    value: target.value,
    expected: scored.expected,
    score: scored.z,
    direction: scored.z > 0 ? 'up' : 'down',
  };
}

/** Whether a move is good or bad for the game, from the metric's "better" direction. */
export function anomalyImpact(
  better: 'higher' | 'lower' | 'neutral',
  direction: 'up' | 'down',
): 'good' | 'bad' | 'neutral' {
  if (better === 'neutral') return 'neutral';
  return (better === 'higher') === (direction === 'up') ? 'good' : 'bad';
}
