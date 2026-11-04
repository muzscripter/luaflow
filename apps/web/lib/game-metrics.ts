import type { InsightMetricDto, InsightMetricId, MetricPointDto } from '@luaflow/contracts';
import { rangeDays, type Range } from '../components/dash/range';
import { chartValue } from './insights';

/*
 * Turning the daily Roblox series shipLua stores (90 days per metric, 28 for performance ones)
 * into what the game pages draw: a window of days, its summary against the window before, and
 * the few numbers we can honestly derive from two real series. Nothing here invents a value: a day missing from either
 * side stays missing.
 */

export { rangeDays, type Range };

/** Days kept per metric by the insights job. */
export const STORED_DAYS = 90;

/** Whether a range has a full window of stored days before it to compare against. */
export const canCompare = (range: Range): boolean => rangeDays(range) * 2 <= STORED_DAYS;

/** Whether `present` of `expected` days is enough (80%) to compare a window honestly. */
export const hasCoverage = (present: number, expected: number): boolean =>
  expected > 0 && present >= Math.ceil(expected * 0.8);

/** The last `days` of a date-sorted series, by calendar day, not by count of points. */
export function lastDays<T extends { date: string }>(points: T[], days: number, end?: string): T[] {
  if (points.length === 0) return [];
  const last = end ?? points[points.length - 1]!.date;
  const from = shiftDay(last, -(days - 1));
  return points.filter((p) => p.date >= from && p.date <= last);
}

/** The window of the same length just before the last `days`. */
export function priorDays<T extends { date: string }>(
  points: T[],
  days: number,
  end?: string,
): T[] {
  if (points.length === 0) return [];
  const last = end ?? points[points.length - 1]!.date;
  return lastDays(points, days, shiftDay(last, -days));
}

/**
 * The newest day across several series. Charts and tables that show several metrics cut their
 * window from here, so a metric Roblox reports late (day 30 retention) cannot stretch the range.
 */
export function latestDay(series: { points: { date: string }[] }[]): string | undefined {
  let last: string | undefined;
  for (const s of series) {
    const date = s.points.at(-1)?.date;
    if (date && (!last || date > last)) last = date;
  }
  return last;
}

export function shiftDay(date: string, by: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

export const average = (points: { value: number }[]): number | null =>
  points.length === 0 ? null : points.reduce((sum, p) => sum + p.value, 0) / points.length;

export const total = (points: { value: number }[]): number | null =>
  points.length === 0 ? null : points.reduce((sum, p) => sum + p.value, 0);

export const highest = (points: { value: number }[]): number | null =>
  points.length === 0 ? null : Math.max(...points.map((p) => p.value));

/** The last day against the day right before it, or null when that day is missing or zero. */
export function dayBeforeChange(points: MetricPointDto[]): number | null {
  const last = points.at(-1);
  const before = points.at(-2);
  if (!last || !before || before.date !== shiftDay(last.date, -1)) return null;
  return before.value === 0 ? null : (last.value - before.value) / before.value;
}

export type Summary = 'sum' | 'average' | 'max';

/** Revenue adds up over days; a daily peak is read at its highest; the rest are averaged. */
export const summarizes = (metric: InsightMetricId): Summary =>
  metric === 'DailyRevenue' ? 'sum' : metric === 'PeakConcurrentPlayers' ? 'max' : 'average';

export interface WindowSummary {
  value: number | null;
  previous: number | null;
  /** (value - previous) / previous, or null when either is missing. */
  change: number | null;
  /** True when a point in the window is Projected or not statistically significant. */
  tentative: boolean;
  days: number;
}

export function summarize(points: MetricPointDto[], range: Range, how: Summary): WindowSummary {
  const days = rangeDays(range);
  const now = lastDays(points, days);
  const before = canCompare(range) ? priorDays(points, days) : [];
  const pick = how === 'sum' ? total : how === 'max' ? highest : average;
  const value = pick(now);
  // A short previous window would compare unlike with unlike.
  const previous = before.length >= Math.ceil(days * 0.8) ? pick(before) : null;
  const change =
    value !== null && previous !== null && previous !== 0 ? (value - previous) / previous : null;
  return {
    value,
    previous,
    change,
    tentative: now.some((p) => p.status !== null && p.status !== 'Valid'),
    days: now.length,
  };
}

/** Points ready for a chart: shares as percentages, and Roblox's status kept per point. */
export function chartPoints(metric: InsightMetricDto, range: Range, end?: string) {
  return lastDays(metric.points, rangeDays(range), end).map((p) => ({
    date: p.date,
    value: chartValue(metric.unit, p.value),
    ...(p.status ? { status: p.status } : {}),
  }));
}

/**
 * Average revenue per daily player, for days where Roblox reported both revenue and daily active
 * users. Derived, so the page labels it as such.
 */
export function revenuePerDailyUser(
  revenue: MetricPointDto[],
  dau: MetricPointDto[],
): MetricPointDto[] {
  const players = new Map(dau.map((p) => [p.date, p]));
  const out: MetricPointDto[] = [];
  for (const point of revenue) {
    const day = players.get(point.date);
    if (!day || day.value <= 0) continue;
    const tentative =
      (point.status !== null && point.status !== 'Valid') ||
      (day.status !== null && day.status !== 'Valid');
    out.push({
      date: point.date,
      value: point.value / day.value,
      status: tentative ? 'Projected' : point.status,
    });
  }
  return out;
}

/**
 * Hours played each day: Roblox's playtime per daily player times daily players, for days where
 * Roblox reported both. Derived, so the page labels it as such.
 */
export function hoursPlayed(
  playtimePerPlayer: MetricPointDto[],
  dau: MetricPointDto[],
): MetricPointDto[] {
  const players = new Map(dau.map((p) => [p.date, p]));
  const out: MetricPointDto[] = [];
  for (const point of playtimePerPlayer) {
    const day = players.get(point.date);
    if (!day) continue;
    const tentative =
      (point.status !== null && point.status !== 'Valid') ||
      (day.status !== null && day.status !== 'Valid');
    out.push({
      date: point.date,
      value: (point.value * day.value) / 60,
      status: tentative ? 'Projected' : point.status,
    });
  }
  return out;
}

/** Joins several series on their dates, for one table with a column per metric. */
export function joinByDate(
  series: { key: string; points: { date: string; value: number }[] }[],
): { date: string; values: Record<string, number | null> }[] {
  const dates = new Set<string>();
  for (const s of series) for (const p of s.points) dates.add(p.date);
  const lookup = series.map(
    (s) => [s.key, new Map(s.points.map((p) => [p.date, p.value]))] as const,
  );
  return [...dates]
    .sort()
    .reverse()
    .map((date) => ({
      date,
      values: Object.fromEntries(lookup.map(([key, map]) => [key, map.get(date) ?? null])),
    }));
}
