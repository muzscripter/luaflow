/**
 * Layout helpers for Creator Hub–style percentile tracks (median + strong end).
 * Bars are only meaningful when Roblox (or another source) supplied benchmark numbers —
 * callers must omit the bar when those numbers are missing.
 */

export type PercentileBetter = 'higher' | 'lower';

export interface PercentileMarks {
  /** This game’s value on the same scale as the benchmarks. */
  own: number | null;
  /** 50th percentile of similar experiences. */
  median: number;
  /** Strong end: usually 90th (or 10th when lower is better). */
  strong?: number | null;
  better?: PercentileBetter;
}

export interface PercentileLayout {
  /** Domain max used for positioning (includes headroom). */
  top: number;
  /** 0–1 positions along the track. */
  ownAt: number | null;
  medianAt: number;
  strongAt: number | null;
  /** Whether the game sits at or past the median in the “better” direction. */
  aheadOfMedian: boolean | null;
}

/** Scale so the farthest mark sits near ~87% of the track (15% headroom). */
export function percentileTop(marks: PercentileMarks): number {
  const values = [marks.median, marks.own ?? 0, marks.strong ?? 0].filter(
    (v) => Number.isFinite(v) && v >= 0,
  );
  const peak = Math.max(0, ...values);
  return peak > 0 ? peak * 1.15 : 1;
}

export function percentileAt(value: number, top: number): number {
  if (!Number.isFinite(value) || top <= 0) return 0;
  return Math.min(Math.max(value / top, 0), 1);
}

export function percentileLayout(marks: PercentileMarks): PercentileLayout {
  const better = marks.better ?? 'higher';
  const top = percentileTop(marks);
  const own = marks.own !== null && Number.isFinite(marks.own) ? marks.own : null;
  const strong =
    marks.strong !== null && marks.strong !== undefined && Number.isFinite(marks.strong)
      ? marks.strong
      : null;
  let aheadOfMedian: boolean | null = null;
  if (own !== null) {
    aheadOfMedian = better === 'lower' ? own <= marks.median : own >= marks.median;
  }
  return {
    top,
    ownAt: own === null ? null : percentileAt(own, top),
    medianAt: percentileAt(marks.median, top),
    strongAt: strong === null ? null : percentileAt(strong, top),
    aheadOfMedian,
  };
}

export function strongEndLabel(better: PercentileBetter = 'higher'): string {
  return better === 'lower' ? 'best 10%' : 'top 10%';
}
