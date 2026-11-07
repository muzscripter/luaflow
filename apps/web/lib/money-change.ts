import type { InsightMetricDto } from '@luaflow/contracts';
import { computeDelta } from '../components/dash/delta';
import { arppuDays, SCORE_DAYS } from './scorecard';
import { average, hasCoverage, lastDays, priorDays, total } from './game-metrics';

/*
 * How the money numbers moved against the 28 days before them, from the same stored Roblox days.
 * A previous window that is mostly missing makes no claim (null), like the KPI tiles.
 */

export interface MoneyChanges {
  revenue: number | null;
  payers: number | null;
  conversion: number | null;
  arppu: number | null;
}

const asFraction = (unit: InsightMetricDto['unit'], value: number) =>
  unit === 'share' && value > 1 ? value / 100 : value;

/** The last window, or empty when fewer than 80% of its days are stored. */
function now<T extends { date: string }>(points: T[], end: string | undefined): T[] {
  const recent = lastDays(points, SCORE_DAYS, end);
  return hasCoverage(recent.length, SCORE_DAYS) ? recent : [];
}

/** The earlier window, or empty when fewer than 80% of its days are stored. */
function before<T extends { date: string }>(points: T[], end: string | undefined): T[] {
  const prior = priorDays(points, SCORE_DAYS, end);
  return hasCoverage(prior.length, SCORE_DAYS) ? prior : [];
}

function payersPerDay(
  players: { value: number }[],
  share: { value: number }[],
  unit: InsightMetricDto['unit'],
): number | null {
  const count = average(players);
  const rate = average(share);
  return count === null || rate === null ? null : count * asFraction(unit, rate);
}

export function moneyChanges(metrics: InsightMetricDto[], end?: string): MoneyChanges {
  const find = (id: string) => metrics.find((m) => m.metric === id);
  const revenue = find('DailyRevenue');
  const cvr = find('PayingUsersCVR');
  const dau = find('DailyActiveUsers');
  return {
    revenue: revenue
      ? computeDelta(total(now(revenue.points, end)), total(before(revenue.points, end)))
      : null,
    conversion: cvr
      ? computeDelta(average(now(cvr.points, end)), average(before(cvr.points, end)))
      : null,
    payers:
      dau && cvr
        ? computeDelta(
            payersPerDay(now(dau.points, end), now(cvr.points, end), cvr.unit),
            payersPerDay(before(dau.points, end), before(cvr.points, end), cvr.unit),
          )
        : null,
    arppu:
      revenue && cvr && dau
        ? (() => {
            const daily = arppuDays(revenue.points, cvr, dau.points);
            return computeDelta(average(now(daily, end)), average(before(daily, end)));
          })()
        : null,
  };
}
