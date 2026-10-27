/** Pure layout for the activity calendar: days into week columns, in UTC. */

const DAY_MS = 86_400_000;

export interface CalendarDay {
  date: string;
  /** null: no data for that day (not the same as zero). */
  value: number | null;
}

export interface CalendarWeek {
  /** 7 slots by weekday; null outside the data range. */
  days: (CalendarDay | null)[];
  /** Short month name when this week holds the 1st of a month (or is the first week). */
  month?: string;
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const monthName = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });

/**
 * Weeks from the first to the last date in `days` (any order). Days in that span that are not
 * in the input are filled with value null. `weekStart` 0 = Sunday, 1 = Monday.
 */
export function calendarWeeks(
  days: readonly { date: string; value: number }[],
  weekStart: 0 | 1 = 1,
): CalendarWeek[] {
  const values = new Map<string, number>();
  for (const d of days) {
    values.set(d.date.slice(0, 10), d.value);
  }
  const sorted = [...values.keys()].sort();
  const firstKey = sorted[0];
  const lastKey = sorted.at(-1);
  if (firstKey === undefined || lastKey === undefined) {
    return [];
  }
  const first = Date.parse(`${firstKey}T00:00:00Z`);
  const last = Date.parse(`${lastKey}T00:00:00Z`);
  const offset = (new Date(first).getUTCDay() - weekStart + 7) % 7;
  const weeks: CalendarWeek[] = [];
  for (let start = first - offset * DAY_MS; start <= last; start += 7 * DAY_MS) {
    const week: CalendarWeek = { days: [] };
    for (let i = 0; i < 7; i++) {
      const ms = start + i * DAY_MS;
      if (ms < first || ms > last) {
        week.days.push(null);
        continue;
      }
      const date = iso(ms);
      week.days.push({ date, value: values.get(date) ?? null });
      if (new Date(ms).getUTCDate() === 1 || (weeks.length === 0 && week.month === undefined)) {
        week.month = monthName.format(ms);
      }
    }
    weeks.push(week);
  }
  return weeks;
}
