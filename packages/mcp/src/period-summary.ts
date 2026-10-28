import {
  SPLIT_DIMENSIONS,
  type AnalyticsQuery,
  type MetricId,
  type QueryResultDto,
} from '@luaflow/contracts';

type SplitDimension = (typeof SPLIT_DIMENSIONS)[number];

/** Key metrics a weekly/monthly summary covers, in display order. */
export const PERIOD_SUMMARY_METRICS = [
  { id: 'DailyActiveUsers', label: 'DAU' },
  { id: 'Visits', label: 'Sessions (visits)' },
  { id: 'DailyRevenue', label: 'Revenue (Robux)' },
  { id: 'AverageRevenuePerUser', label: 'ARPU (Robux)' },
  { id: 'AverageRevenuePerPayingUser', label: 'ARPPU (Robux)' },
  { id: 'PayingUsersCVR', label: 'Payer conversion' },
  { id: 'ForwardD1Retention', label: 'D1 retention' },
  { id: 'ForwardD7Retention', label: 'D7 retention' },
  { id: 'ForwardD30Retention', label: 'D30 retention' },
  { id: 'AverageSessionLengthMinutes', label: 'Avg session (min)' },
] as const satisfies ReadonlyArray<{ id: MetricId; label: string }>;

export type PeriodKind = 'week' | 'month';

export interface PeriodSummaryInput {
  projectId: string;
  period: PeriodKind;
  compare: boolean;
  split: Extract<SplitDimension, 'none' | 'build' | 'place_version'>;
  /** UTC "today" for the range end (inclusive). */
  asOf: Date;
}

export interface PeriodSummaryRow {
  metricId: MetricId;
  label: string;
  source: string;
  unit: string;
  /** Average (or latest for retention-like shares) over the period. */
  value: number | null;
  previous: number | null;
  change: number | null;
  series: { label: string; value: number | null }[];
}

export interface PeriodSummaryResult {
  projectId: string;
  period: PeriodKind;
  from: string;
  to: string;
  compareFrom: string | null;
  compareTo: string | null;
  split: PeriodSummaryInput['split'];
  metrics: PeriodSummaryRow[];
}

const DAY_MS = 86_400_000;

function dayString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(day: string, days: number): string {
  return dayString(new Date(new Date(`${day}T00:00:00.000Z`).getTime() + days * DAY_MS));
}

/** Inclusive UTC day range ending yesterday (latest complete day). */
export function periodRange(period: PeriodKind, asOf: Date): { from: string; to: string } {
  const to = dayString(new Date(asOf.getTime() - DAY_MS));
  const length = period === 'week' ? 7 : 30;
  return { from: addDays(to, -(length - 1)), to };
}

function priorRange(from: string, to: string): { from: string; to: string } {
  const length =
    Math.round(
      (new Date(`${to}T00:00:00.000Z`).getTime() - new Date(`${from}T00:00:00.000Z`).getTime()) /
        DAY_MS,
    ) + 1;
  return { from: addDays(from, -length), to: addDays(from, -1) };
}

function summarizeSeries(series: QueryResultDto['series'][number] | undefined): number | null {
  if (!series || series.points.length === 0) return null;
  const values = series.points
    .map((point) => point.value)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (values.length === 0) return null;
  // Retention and conversion are shares: prefer the latest complete point over an average.
  if (series.total !== null && series.total !== undefined && Number.isFinite(series.total)) {
    // For count/revenue metrics, total across the window is more useful than the daily average.
    const unitHint = series.label;
    void unitHint;
  }
  const sum = values.reduce((a, b) => a + b, 0);
  return sum / values.length;
}

function primaryValue(result: QueryResultDto): number | null {
  const main = result.series[0];
  if (!main) return null;
  const unit = result.metric.unit;
  if (unit === 'count' || unit === 'robux') {
    const values = main.points
      .map((point) => point.value)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    if (values.length === 0) return null;
    return values.reduce((a, b) => a + b, 0);
  }
  return summarizeSeries(main);
}

function changeRatio(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}

/**
 * Builds the analytics queries for a period summary. The caller runs each query through the
 * tenant-scoped query engine and feeds results back into {@link assemblePeriodSummary}.
 */
export function periodSummaryQueries(input: PeriodSummaryInput): {
  range: { from: string; to: string };
  prior: { from: string; to: string } | null;
  queries: { metricId: MetricId; label: string; query: AnalyticsQuery }[];
} {
  const range = periodRange(input.period, input.asOf);
  const prior = input.compare ? priorRange(range.from, range.to) : null;
  const queries = PERIOD_SUMMARY_METRICS.map(({ id, label }) => ({
    metricId: id,
    label,
    query: {
      metric: id,
      from: range.from,
      to: range.to,
      granularity: 'day' as const,
      split: input.split,
      splitLimit: 5,
      filters: [],
      compare: input.compare ? ('previous_period' as const) : ('none' as const),
      environment: 'LIVE' as const,
    },
  }));
  return { range, prior, queries };
}

export function assemblePeriodSummary(
  input: PeriodSummaryInput,
  results: { metricId: MetricId; label: string; result: QueryResultDto | null }[],
): PeriodSummaryResult {
  const { range, prior } = periodSummaryQueries(input);
  return {
    projectId: input.projectId,
    period: input.period,
    from: range.from,
    to: range.to,
    compareFrom: prior?.from ?? null,
    compareTo: prior?.to ?? null,
    split: input.split,
    metrics: results.map(({ metricId, label, result }) => {
      if (!result) {
        return {
          metricId,
          label,
          source: 'unavailable',
          unit: '',
          value: null,
          previous: null,
          change: null,
          series: [],
        };
      }
      const value = primaryValue(result);
      const previous = result.compare?.[0]
        ? primaryValue({ ...result, series: result.compare })
        : null;
      return {
        metricId,
        label,
        source: result.metric.source,
        unit: result.metric.unit,
        value,
        previous,
        change: changeRatio(value, previous),
        series: result.series.slice(0, 5).map((one) => ({
          label: one.label,
          value: summarizeSeries(one),
        })),
      };
    }),
  };
}
