import { AppError } from '@luaflow/contracts';

export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;
/** Hourly buckets are offered for short ranges only; longer ones are read by day. */
export const MAX_HOURLY_DAYS = 14;
/** The longest range any analytics query covers. */
export const MAX_RANGE_DAYS = 400;

export type Granularity = 'hour' | 'day';

/** Midnight UTC of a YYYY-MM-DD day. */
export function dayStart(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function dayString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  return dayString(new Date(dayStart(day).getTime() + days * DAY_MS));
}

/** Days from `from` to `to`, both included. */
export function daysInRange(from: string, to: string): number {
  return Math.round((dayStart(to).getTime() - dayStart(from).getTime()) / DAY_MS) + 1;
}

/** The half-open UTC instant range [from 00:00, day after `to` 00:00). */
export function instantRange(from: string, to: string): { start: Date; end: Date } {
  return { start: dayStart(from), end: dayStart(addDays(to, 1)) };
}

/** The range of the same length that ends the day before `from`. */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const length = daysInRange(from, to);
  return { from: addDays(from, -length), to: addDays(from, -1) };
}

export function truncate(date: Date, granularity: Granularity): Date {
  const step = granularity === 'hour' ? HOUR_MS : DAY_MS;
  return new Date(Math.floor(date.getTime() / step) * step);
}

/** Start of every bucket in [start, end), aligned to UTC hours or days. */
export function bucketStarts(start: Date, end: Date, granularity: Granularity): Date[] {
  const step = granularity === 'hour' ? HOUR_MS : DAY_MS;
  const out: Date[] = [];
  for (let t = truncate(start, granularity).getTime(); t < end.getTime(); t += step) {
    out.push(new Date(t));
  }
  return out;
}

/** Refuses ranges the query engine does not serve, with a message people can act on. */
export function assertRange(from: string, to: string, granularity: Granularity = 'day'): void {
  if (from > to) {
    throw new AppError('validation_failed', 'The start day must be on or before the end day.', [
      { path: 'from', message: 'from must be on or before to' },
    ]);
  }
  const days = daysInRange(from, to);
  if (days > MAX_RANGE_DAYS) {
    throw new AppError('validation_failed', `Pick a range of at most ${MAX_RANGE_DAYS} days.`, [
      { path: 'from', message: `at most ${MAX_RANGE_DAYS} days` },
    ]);
  }
  if (granularity === 'hour' && days > MAX_HOURLY_DAYS) {
    throw new AppError(
      'validation_failed',
      `Hourly charts cover at most ${MAX_HOURLY_DAYS} days. Use daily buckets for longer ranges.`,
      [{ path: 'granularity', message: `hourly ranges are at most ${MAX_HOURLY_DAYS} days` }],
    );
  }
}
