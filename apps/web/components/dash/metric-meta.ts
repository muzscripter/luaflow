import type { Better } from './delta';

/** The groups a metric belongs to for icon and colour. */
export type MetricFamily = 'players' | 'retention' | 'revenue' | 'stability' | 'engagement';

interface Meta {
  family: MetricFamily;
  /** Which way is good. `neither` keeps a change grey. */
  better: Better;
}

const m = (family: MetricFamily, better: Better = 'higher'): Meta => ({ family, better });

/** One place that says which way is good for each metric key, and which family it is in. */
export const METRIC_META: Readonly<Record<string, Meta>> = {
  // Roblox Analytics Query API
  DailyActiveUsers: m('players'),
  MonthlyActiveUsers: m('players'),
  Visits: m('players'),
  PeakConcurrentPlayers: m('players'),
  DauMauStickiness: m('retention'),
  ForwardD1Retention: m('retention'),
  ForwardD7Retention: m('retention'),
  ForwardD30Retention: m('retention'),
  AverageSessionLengthMinutes: m('engagement'),
  AveragePlayTimeMinutesPerDAU: m('engagement'),
  DailyRevenue: m('revenue'),
  PayingUsers: m('revenue'),
  PayingUsersCVR: m('revenue'),
  AverageRevenuePerPayingUser: m('revenue'),
  AverageRevenuePerUser: m('revenue'),
  ImpressionCVR: m('revenue'),
  QualifiedEndToEndCVR: m('revenue'),
  ClientCrashRate15m: m('stability', 'lower'),
  MemoryUsageAvg: m('stability', 'lower'),
  OomUnexpectedExits: m('stability', 'lower'),
  ServerCrashCount: m('stability', 'lower'),
  ServerFrameRateAvg: m('stability'),
  // shipLua SDK
  'sdk.active_users': m('players'),
  'sdk.new_users': m('players'),
  'sdk.returning_users': m('retention'),
  'sdk.sessions': m('engagement'),
  'sdk.avg_session_seconds': m('engagement'),
  'sdk.playtime_per_user_seconds': m('engagement'),
  'sdk.revenue_robux': m('revenue'),
  'sdk.paying_users': m('revenue'),
  'sdk.payer_conversion': m('revenue'),
  'sdk.arpdau_robux': m('revenue'),
  'sdk.arppu_robux': m('revenue'),
  'sdk.event_count': m('engagement', 'neither'),
  'sdk.event_users': m('engagement', 'neither'),
  'sdk.event_value_sum': m('engagement', 'neither'),
  'sdk.errors': m('stability', 'lower'),
  // Common names elsewhere
  churn: m('retention', 'lower'),
  crash_rate: m('stability', 'lower'),
  error_rate: m('stability', 'lower'),
};

/** Which way is good for a metric key; `fallback` when the key is not known. */
export function goodDirection(metric: string, fallback: Better = 'neither'): Better {
  return METRIC_META[metric]?.better ?? fallback;
}

export function metricFamily(metric: string): MetricFamily | undefined {
  return METRIC_META[metric]?.family;
}

/** The API's own `better` ('neutral' for no good side) as a `Better`. */
export function betterFromApi(value: 'higher' | 'lower' | 'neutral'): Better {
  return value === 'neutral' ? 'neither' : value;
}
