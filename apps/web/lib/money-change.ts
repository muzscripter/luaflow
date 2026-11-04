import type { InsightMetricDto } from '@luaflow/contracts';
import { computeDelta } from '../components/dash/delta';
import { arppuDays, SCORE_DAYS } from './scorecard';
import { average, lastDays, priorDays, total } from './game-metrics';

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

const asFraction = (value: number) => (value > 1 ? value / 100 : value);

/** The earlier window, or empty when fewer than 80% of its days are stored. */
function before<T extends { date: string }>(points: T[], end: string | undefined): T[] {
  const prior = priorDays(points, SCORE_DAYS, end);
  return prior.length >= Math.ceil(SCORE_DAYS * 0.8) ? prior : [];
}

function payersPerDay(players: { value: number }[], share: { value: number }[]): number | null {
  const count = average(players);
  const rate = average(share);
  return count === null || rate === null ? null : count * asFraction(rate);
}

export function moneyChanges(metrics: InsightMetricDto[], end?: string): MoneyChanges {
  const find = (id: string) => metrics.find((m) => m.metric === id);
  const revenue = find('DailyRevenue');
  const cvr = find('PayingUsersCVR');
  const dau = find('DailyActiveUsers');
  return {
    revenue: revenue
      ? computeDelta(
          total(lastDays(revenue.points, SCORE_DAYS, end)),
          total(before(revenue.points, end)),
        )
      : null,
    conversion: cvr
      ? computeDelta(
          average(lastDays(cvr.points, SCORE_DAYS, end)),
          average(before(cvr.points, end)),
        )
      : null,
    payers:
      dau && cvr
        ? computeDelta(
            payersPerDay(
              lastDays(dau.points, SCORE_DAYS, end),
              lastDays(cvr.points, SCORE_DAYS, end),
            ),
            payersPerDay(before(dau.points, end), before(cvr.points, end)),
          )
        : null,
    arppu:
      revenue && cvr && dau
        ? (() => {
            const daily = arppuDays(revenue.points, cvr, dau.points);
            return computeDelta(
              average(lastDays(daily, SCORE_DAYS, end)),
              average(before(daily, end)),
            );
          })()
        : null,
  };
}
