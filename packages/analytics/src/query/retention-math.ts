import type { RetentionQuery } from '@luaflow/contracts';
import { addDays } from './time.js';

/** Activity of one cohort `offset` days after its cohort day. */
export interface OffsetRow {
  cohortDay: string;
  offset: number;
  users: number;
  robux: number;
  playtime: number;
}

/** How many players of a cohort were last active `lastOffset` days after their first day. */
export interface LastOffsetRow {
  cohortDay: string;
  lastOffset: number;
  players: number;
}

export interface CohortValues {
  cohortDay: string;
  size: number;
  values: (number | null)[];
}

/**
 * Retention or cumulative per-user values for each cohort and requested day:
 * - retention, classic: share active exactly N days after the cohort day;
 * - retention, rolling: share active on day N or any later day;
 * - revenue_per_user / playtime_per_user: cumulative Robux or seconds over days 0..N per member.
 * A day that has not fully happened yet (cohort day + N after `today`) is null.
 */
export function cohortValues(input: {
  sizes: ReadonlyMap<string, number>;
  offsets: readonly OffsetRow[];
  lastOffsets: readonly LastOffsetRow[];
  days: readonly number[];
  metric: RetentionQuery['metric'];
  rolling: boolean;
  today: string;
}): CohortValues[] {
  const cohorts = [...input.sizes.entries()]
    .filter(([, size]) => size > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  return cohorts.map(([cohortDay, size]) => {
    const offsets = input.offsets.filter((r) => r.cohortDay === cohortDay);
    const last = input.lastOffsets.filter((r) => r.cohortDay === cohortDay);
    const values = input.days.map((n) => {
      if (addDays(cohortDay, n) > input.today) return null;
      if (input.metric === 'retention') {
        const users = input.rolling
          ? last.filter((r) => r.lastOffset >= n).reduce((s, r) => s + r.players, 0)
          : (offsets.find((r) => r.offset === n)?.users ?? 0);
        return users / size;
      }
      const field = input.metric === 'revenue_per_user' ? 'robux' : 'playtime';
      const sum = offsets.filter((r) => r.offset <= n).reduce((s, r) => s + r[field], 0);
      return sum / size;
    });
    return { cohortDay, size, values };
  });
}

/** Size-weighted average per requested day, over the cohorts that reached that day. */
export function weightedAverage(
  cohorts: readonly CohortValues[],
  dayCount: number,
): (number | null)[] {
  return Array.from({ length: dayCount }, (_, i) => {
    let weight = 0;
    let sum = 0;
    for (const cohort of cohorts) {
      const value = cohort.values[i];
      if (value === null || value === undefined) continue;
      weight += cohort.size;
      sum += value * cohort.size;
    }
    return weight > 0 ? sum / weight : null;
  });
}

/** Roblox reports retention as a fraction or a percentage depending on the metric; use fractions. */
export function asFraction(value: number): number {
  return value > 1 ? value / 100 : value;
}
