/** Calendar dates are stored as UTC midnight; these helpers keep them as YYYY-MM-DD strings. */

const DAY_MS = 86_400_000;

export function toDateString(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function fromDateString(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function addDays(date: string, days: number): string {
  return toDateString(new Date(fromDateString(date).getTime() + days * DAY_MS));
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((fromDateString(to).getTime() - fromDateString(from).getTime()) / DAY_MS);
}

/**
 * The member's local date, as sent by their browser. Accepted only within a day of the server's
 * UTC date (every real timezone is), so a wrong clock cannot shift what counts as overdue.
 */
export function resolveToday(requested: string | undefined, now: Date): string {
  const serverToday = toDateString(now);
  if (requested && Math.abs(daysBetween(serverToday, requested)) <= 1) {
    return requested;
  }
  return serverToday;
}
