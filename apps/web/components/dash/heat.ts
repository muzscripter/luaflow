/** Colour scale for heatmap cells: surface at 0, the accent at 1. Pure, for reuse and tests. */

export function intensity(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || max <= min) {
    return value > min ? 1 : 0;
  }
  return Math.min(Math.max((value - min) / (max - min), 0), 1);
}

/** A CSS colour mixing the accent into the cell surface; never fully transparent for non-zero. */
export function heatColor(level: number): string {
  if (level <= 0) {
    return 'var(--color-surface-2)';
  }
  const pct = Math.round(10 + level * 72);
  return `color-mix(in oklab, var(--color-accent) ${pct}%, var(--color-surface-2))`;
}

/** Light cells need dark text to stay readable. */
export const heatTextClass = (level: number) => (level > 0.6 ? 'text-bg' : 'text-fg-2');

/** Bucket a value into 0..levels-1 for discrete scales such as the activity calendar. */
export function heatLevel(value: number, max: number, levels = 5): number {
  if (!(value > 0) || !(max > 0)) {
    return 0;
  }
  return Math.min(levels - 1, Math.max(1, Math.ceil((value / max) * (levels - 1))));
}
