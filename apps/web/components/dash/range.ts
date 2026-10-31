/**
 * Date ranges for dashboards. Roblox keeps performance metrics for 28 days and the rest for
 * years; shipLua stores 90 days of the standard ones. Callers decide which ranges they offer.
 */

export const RANGES = ['7d', '14d', '28d', '90d'] as const;
export type Range = (typeof RANGES)[number];
export const DEFAULT_RANGE: Range = '28d';

const DAY_MS = 86_400_000;

export function isRange(value: unknown): value is Range {
  return typeof value === 'string' && (RANGES as readonly string[]).includes(value);
}

export function rangeDays(range: Range): number {
  return { '7d': 7, '14d': 14, '28d': 28, '90d': 90 }[range];
}

/** "Last 28 days", for labels and screen readers. */
export function rangeLabel(range: Range): string {
  return `Last ${rangeDays(range)} days`;
}

/** "prior 28 days", for delta text. */
export function priorLabel(range: Range): string {
  return `prior ${rangeDays(range)} days`;
}

/** Day number since the epoch in UTC; dates are 'YYYY-MM-DD' or full ISO strings. */
function dayOf(date: string): number {
  const ms = Date.parse(date.length === 10 ? `${date}T00:00:00Z` : date);
  return Math.floor(ms / DAY_MS);
}

interface SliceOptions {
  /** The last day of the window. Defaults to the date of the last point. */
  end?: string;
  /** Shift the window back by whole windows: 1 gives the prior period of the same length. */
  offset?: number;
}

/**
 * The points inside the last N days of `range`, inclusive of the end day. Points must be sorted
 * ascending by date; points with unparseable dates are dropped.
 */
export function sliceToRange<T extends { date: string }>(
  points: readonly T[],
  range: Range,
  { end, offset = 0 }: SliceOptions = {},
): T[] {
  const anchorDate = end ?? points.at(-1)?.date;
  if (anchorDate === undefined) {
    return [];
  }
  const days = rangeDays(range);
  const last = dayOf(anchorDate) - days * offset;
  const first = last - days + 1;
  return points.filter((point) => {
    const day = dayOf(point.date);
    return Number.isFinite(day) && day >= first && day <= last;
  });
}

/** The window of the same length immediately before `sliceToRange(points, range)`. */
export function slicePrior<T extends { date: string }>(
  points: readonly T[],
  range: Range,
  end?: string,
): T[] {
  return sliceToRange(points, range, { offset: 1, ...(end === undefined ? {} : { end }) });
}
