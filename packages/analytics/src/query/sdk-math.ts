import type { SdkMetricId, SeriesDto } from '@luaflow/contracts';

/** Raw per-bucket numbers from one grouped scan of analytics_events. */
export interface Components {
  users: number;
  newUsers: number;
  returningUsers: number;
  events: number;
  sessions: number;
  sessionEnds: number;
  sessionSeconds: number;
  revenue: number;
  payers: number;
  errors: number;
  matchCount: number;
  matchUsers: number;
  matchValue: number;
}

export const ZERO: Components = {
  users: 0,
  newUsers: 0,
  returningUsers: 0,
  events: 0,
  sessions: 0,
  sessionEnds: 0,
  sessionSeconds: 0,
  revenue: 0,
  payers: 0,
  errors: 0,
  matchCount: 0,
  matchUsers: 0,
  matchValue: 0,
};

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

/** The metric's value from the bucket's components; ratios are null when nothing to divide by. */
export function metricValue(metric: SdkMetricId, c: Components): number | null {
  switch (metric) {
    case 'sdk.active_users':
      return c.users;
    case 'sdk.new_users':
      return c.newUsers;
    case 'sdk.returning_users':
      return c.returningUsers;
    case 'sdk.sessions':
      return c.sessions;
    case 'sdk.avg_session_seconds':
      return ratio(c.sessionSeconds, c.sessionEnds);
    case 'sdk.playtime_per_user_seconds':
      return ratio(c.sessionSeconds, c.users);
    case 'sdk.revenue_robux':
      return c.revenue;
    case 'sdk.paying_users':
      return c.payers;
    case 'sdk.payer_conversion':
      return ratio(c.payers, c.users);
    case 'sdk.arpdau_robux':
      return ratio(c.revenue, c.users);
    case 'sdk.arppu_robux':
      return ratio(c.revenue, c.payers);
    case 'sdk.event_count':
      return c.matchCount;
    case 'sdk.event_users':
      return c.matchUsers;
    case 'sdk.event_value_sum':
      return c.matchValue;
    case 'sdk.errors':
      return c.errors;
  }
}

/** One grouped row: `t` is the bucket start in ms, or null for the whole-range row. */
export interface ComponentRow extends Components {
  t: number | null;
  key: string;
}

export interface SeriesKey {
  key: string;
  label: string;
}

/**
 * Builds one series per key with a point for every bucket (empty buckets count as zero
 * activity). Totals come from the whole-range row, so distinct counts and ratios stay exact;
 * ARPDAU's total is revenue over the summed per-bucket active users.
 */
export function assembleSeries(
  metric: SdkMetricId,
  rows: readonly ComponentRow[],
  keys: readonly SeriesKey[],
  buckets: readonly Date[],
): SeriesDto[] {
  return keys.map(({ key, label }) => {
    const byBucket = new Map<number, Components>();
    let whole: Components = ZERO;
    for (const row of rows) {
      if (row.key !== key) continue;
      if (row.t === null) whole = row;
      else byBucket.set(row.t, row);
    }
    const points = buckets.map((bucket) => ({
      t: bucket.toISOString(),
      value: metricValue(metric, byBucket.get(bucket.getTime()) ?? ZERO),
      status: null,
    }));
    let total = metricValue(metric, whole);
    if (metric === 'sdk.arpdau_robux') {
      const userDays = [...byBucket.values()].reduce((sum, c) => sum + c.users, 0);
      total = ratio(whole.revenue, userDays);
    }
    return { key, label, points, total };
  });
}
