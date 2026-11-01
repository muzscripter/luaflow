import type { InsightMetricId } from '@luaflow/contracts';

/**
 * One reading order for every row of key numbers: Players, Came back, Play time, Revenue,
 * Crashes. Eyes learn it once; a page may show fewer tiles, never a different order.
 */
export const KPI_ORDER: readonly InsightMetricId[] = [
  // Players
  'DailyActiveUsers',
  'PeakConcurrentPlayers',
  // Came back
  'ForwardD1Retention',
  'ForwardD7Retention',
  'ForwardD30Retention',
  // Play time
  'AverageSessionLengthMinutes',
  'AveragePlayTimeMinutesPerDAU',
  // Revenue
  'DailyRevenue',
  'PayingUsersCVR',
  // Crashes
  'ClientCrashRate15m',
];

/** Sorts metrics into KPI_ORDER; metrics not in it keep their order, after the rest. */
export function inKpiOrder(metrics: readonly InsightMetricId[]): InsightMetricId[] {
  const rank = (id: InsightMetricId) => {
    const i = KPI_ORDER.indexOf(id);
    return i === -1 ? KPI_ORDER.length : i;
  };
  return metrics
    .map((id, i) => ({ id, i }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.i - b.i)
    .map((x) => x.id);
}
