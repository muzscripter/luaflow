import type { QueryResultDto, RobloxMetricId, SeriesDto } from '@luaflow/contracts';
import type { TransactionClient } from '@luaflow/db';
import { asFraction } from './retention-math.js';
import { bucketStarts, instantRange } from './time.js';

type Status = 'Valid' | 'Projected' | 'NotStatisticallySignificant';
type EmptyReason = QueryResultDto['meta']['emptyReason'];

/** Daily totals cached from the Analytics Query API (see packages/health insights refresh). */
export const ROBLOX_GRANULARITY = 'OneDay';
/** Metrics whose daily values add up over a range; the others show their mean as the total. */
const ADDITIVE = new Set<RobloxMetricId>(['DailyRevenue', 'Visits']);
const RETENTION = new Set<RobloxMetricId>([
  'ForwardD1Retention',
  'ForwardD7Retention',
  'ForwardD30Retention',
]);

const asStatus = (status: string | null): Status | null =>
  status === 'Valid' || status === 'Projected' || status === 'NotStatisticallySignificant'
    ? status
    : null;

export interface RobloxSeriesResult {
  series: SeriesDto;
  isDemo: boolean;
  tentative: boolean;
  freshAt: string | null;
  emptyReason: EmptyReason;
}

/** One series of a Roblox metric over whole UTC days, with Roblox's status on every point. */
export async function robloxSeries(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  metric: RobloxMetricId,
  label: string,
  from: string,
  to: string,
): Promise<RobloxSeriesResult> {
  const { start, end } = instantRange(from, to);
  const rows = await tx.metricObservation.findMany({
    where: {
      orgId,
      projectId,
      metric,
      granularity: ROBLOX_GRANULARITY,
      breakdown: '',
      bucketTime: { gte: start, lt: end },
    },
    orderBy: { bucketTime: 'asc' },
  });
  const fetch = await tx.metricFetch.findFirst({
    where: { orgId, projectId, metric, kind: 'series' },
    orderBy: { fetchedAt: 'desc' },
  });
  const byDay = new Map(rows.map((row) => [row.bucketTime.getTime(), row]));
  const points = bucketStarts(start, end, 'day').map((bucket) => {
    const row = byDay.get(bucket.getTime());
    const value = row ? (RETENTION.has(metric) ? asFraction(row.value) : row.value) : null;
    return { t: bucket.toISOString(), value, status: row ? asStatus(row.status) : null };
  });
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const sum = values.reduce((s, v) => s + v, 0);
  const total = values.length === 0 ? null : ADDITIVE.has(metric) ? sum : sum / values.length;

  let emptyReason: EmptyReason = null;
  if (rows.length === 0) {
    const linked = await tx.projectConnection.count({ where: { orgId, projectId } });
    emptyReason =
      linked === 0 ? 'no_roblox_connection' : fetch ? 'insufficient_data' : 'not_fetched';
  }
  return {
    series: { key: 'all', label, points, total },
    isDemo: rows.some((row) => row.isMock) || (rows.length === 0 && (fetch?.isMock ?? false)),
    tentative: points.some((p) => p.status === 'Projected'),
    freshAt: fetch?.fetchedAt.toISOString() ?? null,
    emptyReason,
  };
}

/** Mean of a Roblox metric's daily values over a range, or null when none are stored. */
export async function robloxAverage(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  metric: RobloxMetricId,
  from: string,
  to: string,
): Promise<{ value: number | null; isMock: boolean }> {
  const { start, end } = instantRange(from, to);
  const rows = await tx.metricObservation.findMany({
    where: {
      orgId,
      projectId,
      metric,
      granularity: ROBLOX_GRANULARITY,
      breakdown: '',
      bucketTime: { gte: start, lt: end },
    },
    select: { value: true, isMock: true },
  });
  if (rows.length === 0) return { value: null, isMock: false };
  const values = rows.map((row) => (RETENTION.has(metric) ? asFraction(row.value) : row.value));
  return {
    value: values.reduce((s, v) => s + v, 0) / values.length,
    isMock: rows.some((row) => row.isMock),
  };
}
