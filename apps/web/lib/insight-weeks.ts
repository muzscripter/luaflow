import type { MetricPointDto } from '@luaflow/contracts';
import { average as mean, shiftDay } from './game-metrics';

/** Roblox keeps 28 days of analytics, so four weeks is all a stats card can offer. */
export const WEEKS = 4;

export interface InsightWeek {
  /** 0 is the latest week Roblox reported, 1 the one before, and so on. */
  index: number;
  start: string;
  end: string;
  label: string;
}

export interface InsightWeekStats {
  days: MetricPointDto[];
  average: number | null;
  min: number | null;
  max: number | null;
  /** Average of the seven days before this week. */
  previous: number | null;
  /** (average - previous) / previous; null when either side is missing. */
  change: number | null;
}

const short = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

/** Seven-day weeks ending on the latest reported day, newest first. Empty without data. */
export function insightWeeks(points: MetricPointDto[], count = WEEKS): InsightWeek[] {
  const latest = points.reduce<string | null>(
    (max, p) => (max === null || p.date > max ? p.date : max),
    null,
  );
  if (latest === null) return [];
  return Array.from({ length: count }, (_, index) => {
    const end = shiftDay(latest, -7 * index);
    const start = shiftDay(end, -6);
    return { index, start, end, label: `${short(start)} – ${short(end)}` };
  });
}

const between = (points: MetricPointDto[], start: string, end: string) =>
  points.filter((p) => p.date >= start && p.date <= end).sort((a, b) => (a.date < b.date ? -1 : 1));

/** Daily values, average, range and the move against the week before, for one week. */
export function insightWeekStats(points: MetricPointDto[], week: InsightWeek): InsightWeekStats {
  const days = between(points, week.start, week.end);
  const values = days.map((d) => d.value);
  const average = mean(days);
  const previous = mean(between(points, shiftDay(week.start, -7), shiftDay(week.start, -1)));
  return {
    days,
    average,
    min: values.length ? Math.min(...values) : null,
    max: values.length ? Math.max(...values) : null,
    previous,
    change:
      average === null || previous === null || previous === 0
        ? null
        : (average - previous) / previous,
  };
}
