import type { InsightBenchmarkDto, InsightMetricDto, InsightMetricId } from '@luaflow/contracts';
import { lastDays, shiftDay } from './game-metrics';
import { shareBeaten } from './scorecard';

/*
 * Realistic game goals. Every goal gets one honest label from this game's own trend and from
 * where similar games sit (Roblox's benchmarks):
 *   Reachable          the current pace gets there by the date
 *   Stretch            needs a solid update: a modest move, or one similar games commonly make
 *   Needs a big change only the best similar games get there, or it is a multiple of today
 * There is no forecast chart: the pace is the straight line through the last 28 days, said in
 * words. Pure, so the labels are tested without a page.
 */

export type GoalLabel = 'reachable' | 'stretch' | 'big';

export const GOAL_LABEL: Record<GoalLabel, string> = {
  reachable: 'Reachable',
  stretch: 'Stretch',
  big: 'Needs a big change',
};

/** Metrics a goal can be set on, in reading order. */
export const GOAL_METRICS: InsightMetricId[] = [
  'DailyActiveUsers',
  'ForwardD1Retention',
  'ForwardD7Retention',
  'AverageSessionLengthMinutes',
  'PayingUsersCVR',
  'DailyRevenue',
  'ClientCrashRate15m',
];

/** Days of history the pace is drawn through. */
const PACE_DAYS = 28;
/** Below this relative move a goal counts as a Stretch, not a big change. */
const STRETCH_GAP = 0.25;
/** Suggestions look this far ahead. */
export const SUGGEST_DAYS = 60;

export interface GoalReading {
  label: GoalLabel;
  /** Today's level: the last 7 days' average, in the metric's own unit. */
  current: number;
  /** Where the current pace lands by the date. */
  pace: number;
  /** The goal is met today. */
  met: boolean;
  /** The pace does not get there by the date: a saved goal is at risk. */
  behind: boolean;
  /** One plain sentence: why this label and what it would take. */
  why: string;
}

interface Inputs {
  metric: InsightMetricDto;
  benchmark: InsightBenchmarkDto | undefined;
  target: number;
  /** YYYY-MM-DD */
  deadline: string;
  /** The latest day Roblox reported (YYYY-MM-DD). */
  end: string;
  format: (value: number) => string;
}

const days = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Least-squares slope per day through a date series; 0 with fewer than 7 points. */
export function slopePerDay(points: { date: string; value: number }[]): number {
  if (points.length < 7) return 0;
  const first = points[0]!.date;
  const xs = points.map((p) => days(first, p.date));
  const ys = points.map((p) => p.value);
  const mx = avg(xs);
  const my = avg(ys);
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

/** Today's level and where the straight line through the last 28 days lands by `deadline`. */
export function paceOf(metric: InsightMetricDto, end: string, deadline: string) {
  const recent = lastDays(metric.points, 7, end);
  if (recent.length === 0) return null;
  const current = avg(recent.map((p) => p.value));
  const slope = slopePerDay(lastDays(metric.points, PACE_DAYS, end));
  const ahead = Math.max(0, days(end, deadline));
  let pace = current + slope * ahead;
  // A share cannot pass 100% or fall below 0; nothing here goes negative.
  pace = Math.max(0, pace);
  if (metric.unit === 'share') pace = Math.min(pace, current > 1 ? 100 : 1);
  return { current, pace };
}

export function readGoal({
  metric,
  benchmark,
  target,
  deadline,
  end,
  format,
}: Inputs): GoalReading | null {
  const p = paceOf(metric, end, deadline);
  if (!p) return null;
  const { current, pace } = p;
  const higher = metric.better === 'higher';
  const reaches = (value: number) => (higher ? value >= target : value <= target);
  const met = reaches(current);
  const paceOk = reaches(pace);
  const base = { current, pace, met, behind: !met && !paceOk };
  const by = shortDate(deadline);
  if (met) {
    return { ...base, label: 'reachable', why: `Already there (${format(current)} now). Keep it.` };
  }
  if (paceOk) {
    return {
      ...base,
      label: 'reachable',
      why: `At the current pace, about ${format(pace)} by ${by}.`,
    };
  }
  const gap = current === 0 ? Infinity : Math.abs(target - current) / current;
  const beats =
    benchmark && benchmark.percentiles.length > 0
      ? shareBeaten(target, benchmark.percentiles, metric.better)
      : null;
  const pace_ = `At the current pace, about ${format(pace)} by ${by}`;
  if (beats !== null && beats >= 90) {
    return {
      ...base,
      label: 'big',
      why: `${pace_}. Only the top 10% of similar games reach ${format(target)}: that usually takes a core loop change or a new mode, not a tweak.`,
    };
  }
  if (gap <= STRETCH_GAP || (beats !== null && beats <= 75)) {
    return {
      ...base,
      label: 'stretch',
      why: `${pace_}. Getting to ${format(target)} needs a solid update aimed at this number${
        beats !== null && beats <= 75 ? ', and plenty of similar games get there' : ''
      }.`,
    };
  }
  const times = higher && current > 0 ? target / current : null;
  return {
    ...base,
    label: 'big',
    why: `${pace_}. ${
      times !== null && times >= 1.5
        ? `That is ${times.toFixed(1)}× today`
        : `That is a ${Math.round(gap * 100)}% move`
    }: usually a core loop change, a genre shift or a hit update with ads behind it.`,
  };
}

export interface GoalSuggestion {
  label: GoalLabel;
  target: number;
  deadline: string;
}

/**
 * Three goals for one metric, one per label, SUGGEST_DAYS ahead: the pace (or today, if the
 * pace is falling), the next mark similar games reach, and the top of similar games.
 */
export function suggestGoals(
  metric: InsightMetricDto,
  benchmark: InsightBenchmarkDto | undefined,
  end: string,
): GoalSuggestion[] {
  const deadline = shiftDay(end, SUGGEST_DAYS);
  const p = paceOf(metric, end, deadline);
  if (!p) return [];
  const higher = metric.better === 'higher';
  const better = (a: number, b: number) => (higher ? a > b : a < b);
  const reachable = better(p.pace, p.current) ? p.pace : p.current;
  const marks = (benchmark?.percentiles ?? [])
    .map((m) => m.value)
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => (higher ? a - b : b - a));
  const nextMark = marks.find((v) => better(v, reachable * (higher ? 1.05 : 0.95)));
  const stretch = nextMark ?? (higher ? reachable * 1.2 : reachable * 0.8);
  const top = marks.at(-1);
  const big =
    top !== undefined && better(top, stretch) ? top : higher ? p.current * 2 : p.current * 0.5;
  return [
    { label: 'reachable', target: tidy(reachable, metric), deadline },
    { label: 'stretch', target: tidy(stretch, metric), deadline },
    { label: 'big', target: tidy(big, metric), deadline },
  ];
}

/** Round a target to what a person would type: whole players, 0.5 min, 0.1 percentage point. */
function tidy(value: number, metric: InsightMetricDto): number {
  switch (metric.unit) {
    case 'count':
    case 'robux':
      return Math.round(value);
    case 'minutes':
      return Math.round(value * 2) / 2;
    case 'share':
      return value > 1 ? Math.round(value * 10) / 10 : Math.round(value * 1000) / 1000;
    case 'percent':
      return Math.round(value * 100) / 100;
  }
}

/**
 * A share typed by a person is a percentage ("25"); Roblox stores it either as a fraction or a
 * percentage. Match whichever this metric's points use.
 */
export function targetFromInput(metric: InsightMetricDto, typed: number): number {
  if (metric.unit !== 'share') return typed;
  const sample = metric.points.at(-1)?.value ?? 0;
  return sample > 1 ? typed : typed / 100;
}

export function inputFromTarget(metric: InsightMetricDto, target: number): number {
  if (metric.unit !== 'share') return target;
  const sample = metric.points.at(-1)?.value ?? 0;
  return sample > 1 ? target : Math.round(target * 1000) / 10;
}

function shortDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
