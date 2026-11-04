import type { InsightMetricDto, InsightMetricId } from '@luaflow/contracts';
import { revenuePerDailyUser, shiftDay, summarizes } from './game-metrics';

/*
 * "What changed between two dates" and "Update vs update": the same sum over two windows of
 * days that Roblox reported. A metric with too few days on either side says so instead of
 * guessing. Pure, so the windows and wording are tested without a page.
 */

export interface Window {
  from: string;
  to: string;
}

export interface CompareRow {
  id: InsightMetricId | 'RevenuePerPlayer';
  label: string;
  unit: InsightMetricDto['unit'];
  better: 'higher' | 'lower';
  a: number | null;
  b: number | null;
  /** (b - a) / a, or null. */
  change: number | null;
  /** 'better' | 'worse' | 'level' | null when either side is missing. */
  direction: 'better' | 'worse' | 'level' | null;
  /** Days with data on each side. */
  daysA: number;
  daysB: number;
}

/** The metrics both comparisons show, in the fixed reading order. */
export const COMPARE_METRICS: InsightMetricId[] = [
  'DailyActiveUsers',
  'ForwardD1Retention',
  'ForwardD7Retention',
  'AverageSessionLengthMinutes',
  'DailyRevenue',
  'PayingUsersCVR',
  'ClientCrashRate15m',
];

/** Below a 3% move a number is called level: daily noise is bigger than that. */
const LEVEL = 0.03;
/** A side needs at least half its days, or at least 2, to count. */
const enough = (days: number, window: Window) =>
  days >= Math.max(2, Math.ceil(windowDays(window) / 2));

export function windowDays(w: Window): number {
  const ms = Date.parse(`${w.to}T00:00:00Z`) - Date.parse(`${w.from}T00:00:00Z`);
  return Math.max(1, Math.round(ms / 86_400_000) + 1);
}

function inWindow<T extends { date: string }>(points: T[], w: Window): T[] {
  return points.filter((p) => p.date >= w.from && p.date <= w.to);
}

function pick(points: { value: number }[], how: ReturnType<typeof summarizes>): number | null {
  if (points.length === 0) return null;
  if (how === 'sum') return points.reduce((s, p) => s + p.value, 0);
  if (how === 'max') return Math.max(...points.map((p) => p.value));
  return points.reduce((s, p) => s + p.value, 0) / points.length;
}

function row(
  base: Pick<CompareRow, 'id' | 'label' | 'unit' | 'better'>,
  points: { date: string; value: number }[],
  a: Window,
  b: Window,
  how: ReturnType<typeof summarizes>,
): CompareRow {
  const pa = inWindow(points, a);
  const pb = inWindow(points, b);
  // Revenue sums over days, so unequal windows compare per day instead.
  const perDay = how === 'sum';
  const va = enough(pa.length, a) ? pick(pa, perDay ? 'average' : how) : null;
  const vb = enough(pb.length, b) ? pick(pb, perDay ? 'average' : how) : null;
  const change = va !== null && vb !== null && va !== 0 ? (vb - va) / va : null;
  const direction =
    change === null
      ? null
      : Math.abs(change) < LEVEL
        ? 'level'
        : change > 0 === (base.better === 'higher')
          ? 'better'
          : 'worse';
  return { ...base, a: va, b: vb, change, direction, daysA: pa.length, daysB: pb.length };
}

export function comparePeriods(metrics: InsightMetricDto[], a: Window, b: Window): CompareRow[] {
  const byId = new Map(metrics.map((m) => [m.metric, m]));
  const rows: CompareRow[] = [];
  for (const id of COMPARE_METRICS) {
    const m = byId.get(id);
    if (!m) continue;
    const how = summarizes(id);
    rows.push(
      row(
        {
          id,
          label: how === 'sum' ? `${m.label} per day` : m.label,
          unit: m.unit,
          better: m.better,
        },
        m.points,
        a,
        b,
        how,
      ),
    );
  }
  const revenue = byId.get('DailyRevenue');
  const dau = byId.get('DailyActiveUsers');
  if (revenue && dau) {
    rows.push(
      row(
        { id: 'RevenuePerPlayer', label: 'Robux per player', unit: 'robux', better: 'higher' },
        revenuePerDailyUser(revenue.points, dau.points),
        a,
        b,
        'average',
      ),
    );
  }
  return rows;
}

/** The days after an update that judge it: the day after release through `days` later. */
export function afterUpdate(releasedAt: string, days = 7): Window {
  const day = releasedAt.slice(0, 10);
  return { from: shiftDay(day, 1), to: shiftDay(day, days) };
}

/** One plain sentence for the comparison: the biggest better and worse moves. */
export function compareHeadline(rows: CompareRow[], names: { a: string; b: string }): string {
  const moved = rows.filter((r) => r.direction === 'better' || r.direction === 'worse');
  if (rows.every((r) => r.direction === null)) {
    return 'Not enough days from Roblox on one side to compare yet.';
  }
  if (moved.length === 0) return `Everything stayed about level from ${names.a} to ${names.b}.`;
  const biggest = (dir: 'better' | 'worse') =>
    moved
      .filter((r) => r.direction === dir)
      .sort((x, y) => Math.abs(y.change!) - Math.abs(x.change!))[0];
  const up = biggest('better');
  const down = biggest('worse');
  const pct = (r: CompareRow) => `${Math.round(Math.abs(r.change!) * 100)}%`;
  const parts: string[] = [];
  if (up) parts.push(`${up.label} got better by ${pct(up)}`);
  if (down) parts.push(`${down.label} got worse by ${pct(down)}`);
  return `From ${names.a} to ${names.b}: ${parts.join('; ')}.`;
}
