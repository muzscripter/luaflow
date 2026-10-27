import type {
  InsightMetricDto,
  InsightMetricId,
  MetricPointDto,
  ReleaseImpactRowDto,
} from '@luaflow/contracts';

/**
 * The Roblox metrics ShipLua reads, with what each means in plain words. Names, units and
 * retention come from the Analytics Query API reference (re-checked 2026-10-27). Thresholds below
 * are ShipLua's own rules of thumb and are labelled as such wherever they are shown.
 */
export interface MetricInfo {
  metric: InsightMetricId;
  label: string;
  description: string;
  unit: InsightMetricDto['unit'];
  better: 'higher' | 'lower';
  group: InsightMetricDto['group'];
  /** How long Roblox keeps it: performance data 28 days, the rest about four years. */
  retentionDays: number;
  /** How often ShipLua reads it again. */
  refreshHours: number;
  /** A relative move after a release that is worth a look (0.15 = 15%). */
  watchAt: number;
  /** Day-N retention needs N days before a day's value exists. */
  lagDays: number;
}

export const METRIC_CATALOG: readonly MetricInfo[] = [
  {
    metric: 'DailyActiveUsers',
    label: 'Daily active users',
    description: 'Distinct players who joined on each day.',
    unit: 'count',
    better: 'higher',
    group: 'engagement',
    retentionDays: 1460,
    refreshHours: 12,
    watchAt: 0.1,
    lagDays: 0,
  },
  {
    metric: 'ForwardD1Retention',
    label: 'Day 1 retention',
    description: 'Share of each day’s new players who came back the next day.',
    unit: 'share',
    better: 'higher',
    group: 'engagement',
    retentionDays: 1460,
    refreshHours: 12,
    watchAt: 0.1,
    lagDays: 1,
  },
  {
    metric: 'ForwardD7Retention',
    label: 'Day 7 retention',
    description: 'Share of each day’s new players who came back seven days later.',
    unit: 'share',
    better: 'higher',
    group: 'engagement',
    retentionDays: 1460,
    refreshHours: 12,
    watchAt: 0.1,
    lagDays: 7,
  },
  {
    metric: 'AverageSessionLengthMinutes',
    label: 'Average session length',
    description: 'How long a play session lasts on average, in minutes.',
    unit: 'minutes',
    better: 'higher',
    group: 'engagement',
    retentionDays: 1460,
    refreshHours: 12,
    watchAt: 0.1,
    lagDays: 0,
  },
  {
    metric: 'ClientCrashRate15m',
    label: 'Crash rate',
    description: 'Share of play sessions that crashed within 15 minutes, as Roblox measures it.',
    unit: 'percent',
    better: 'lower',
    group: 'stability',
    retentionDays: 28,
    refreshHours: 6,
    watchAt: 0.2,
    lagDays: 0,
  },
  {
    metric: 'DailyRevenue',
    label: 'Daily revenue',
    description: 'Robux earned each day from passes, products and subscriptions.',
    unit: 'robux',
    better: 'higher',
    group: 'monetization',
    retentionDays: 1460,
    refreshHours: 12,
    watchAt: 0.15,
    lagDays: 0,
  },
  {
    metric: 'PayingUsersCVR',
    label: 'Payer conversion',
    description: 'Share of daily players who bought something.',
    unit: 'share',
    better: 'higher',
    group: 'monetization',
    retentionDays: 1460,
    refreshHours: 12,
    watchAt: 0.15,
    lagDays: 0,
  },
  {
    metric: 'PeakConcurrentPlayers',
    label: 'Peak players',
    description: 'The most players in the game at once on each day.',
    unit: 'count',
    better: 'higher',
    group: 'engagement',
    retentionDays: 28,
    refreshHours: 6,
    watchAt: 0.15,
    lagDays: 0,
  },
  {
    metric: 'AveragePlayTimeMinutesPerDAU',
    label: 'Playtime per player',
    description: 'Minutes played per daily active user, across all of a day’s sessions.',
    unit: 'minutes',
    better: 'higher',
    group: 'engagement',
    retentionDays: 1460,
    refreshHours: 12,
    watchAt: 0.1,
    lagDays: 0,
  },
  {
    metric: 'ForwardD30Retention',
    label: 'Day 30 retention',
    description: 'Share of each day’s new players who came back thirty days later.',
    unit: 'share',
    better: 'higher',
    group: 'engagement',
    retentionDays: 1460,
    refreshHours: 24,
    watchAt: 0.15,
    lagDays: 30,
  },
];

export const metricInfo = (metric: string) => METRIC_CATALOG.find((m) => m.metric === metric);

/** Metrics with an experimental Roblox benchmark worth showing next to ours. */
export const BENCHMARKED: readonly InsightMetricId[] = [
  'ForwardD1Retention',
  'ForwardD7Retention',
  'AverageSessionLengthMinutes',
  'ClientCrashRate15m',
  'PayingUsersCVR',
];

/**
 * How many days of daily points to keep reading: 90 for standard metrics, so pages can show a
 * quarter; performance metrics stop at Roblox's 28 days by their retention.
 */
export const SERIES_DAYS = 90;
const STEADY = 0.05;
const MIN_DAYS = 3;

/** Retention and conversion arrive as a fraction or a percentage; compare them as fractions. */
export function asFraction(unit: MetricInfo['unit'], value: number): number {
  return unit === 'share' && value > 1 ? value / 100 : value;
}

export function metricRef(projectId: string, metric: string) {
  return `metric:${projectId}:${metric}`;
}

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;

const tentative = (points: MetricPointDto[]) =>
  points.some((p) => p.status !== null && p.status !== 'Valid');

/** Which way a relative change went, for a metric where higher or lower is better. */
export function direction(
  change: number | null,
  better: 'higher' | 'lower',
  threshold = STEADY,
): 'better' | 'worse' | 'steady' | 'unknown' {
  if (change === null) return 'unknown';
  if (Math.abs(change) < threshold) return 'steady';
  return change > 0 === (better === 'higher') ? 'better' : 'worse';
}

/** Last 7 days with data against the 7 before, for the overview. */
export function summarize(info: MetricInfo, points: MetricPointDto[]) {
  const recentPoints = points.slice(-7);
  const priorPoints = points.slice(-14, -7);
  const recent = mean(recentPoints.map((p) => p.value));
  const prior = mean(priorPoints.map((p) => p.value));
  const change =
    recent !== null && prior !== null && prior !== 0 && recentPoints.length >= MIN_DAYS
      ? (recent - prior) / Math.abs(prior)
      : null;
  return {
    recent,
    prior,
    change,
    trend: direction(change, info.better),
    tentative: tentative(recentPoints),
  };
}

export function formatValue(unit: MetricInfo['unit'], value: number): string {
  switch (unit) {
    case 'share':
      return `${(asFraction(unit, value) * 100).toFixed(1)}%`;
    case 'percent':
      return `${value.toFixed(2)}%`;
    case 'minutes':
      return `${value.toFixed(1)} min`;
    case 'robux':
      return `R$${Math.round(value).toLocaleString('en')}`;
    case 'count':
      return Math.round(value).toLocaleString('en');
  }
}

/**
 * The days before and after a release, compared. The statement says what moved and when, and
 * never why: a release lining up with a change is a lead to check, not a cause.
 */
export function compareAroundRelease(
  info: MetricInfo,
  projectId: string,
  points: MetricPointDto[],
  releasedDay: string,
  windowDays: number,
  releaseName: string,
): ReleaseImpactRowDto {
  const day = (offset: number) =>
    new Date(Date.parse(`${releasedDay}T00:00:00Z`) + offset * 86_400_000)
      .toISOString()
      .slice(0, 10);
  const beforeFrom = day(-windowDays);
  const afterTo = day(windowDays);
  // The release day itself is mixed, so it counts on neither side.
  const before = points.filter((p) => p.date >= beforeFrom && p.date < releasedDay);
  const after = points.filter((p) => p.date > releasedDay && p.date <= afterTo);
  const b = mean(before.map((p) => p.value));
  const a = mean(after.map((p) => p.value));
  const enough = before.length >= MIN_DAYS && after.length >= MIN_DAYS;
  const change = enough && b !== null && a !== null && b !== 0 ? (a - b) / Math.abs(b) : null;
  const moved = direction(change, info.better, info.watchAt);
  const verdict = !enough ? 'not_enough_data' : moved === 'unknown' ? 'not_enough_data' : moved;
  const isTentative = tentative([...before, ...after]);
  let statement: string;
  if (!enough) {
    statement = `${info.label}: not enough days yet to compare before and after ${releaseName} (${before.length} before, ${after.length} after; ShipLua waits for ${MIN_DAYS} on each side).`;
  } else if (b === null || a === null || change === null) {
    statement = `${info.label}: no comparison, Roblox reported zero before ${releaseName}.`;
  } else {
    const pct = `${Math.abs(Math.round(change * 100))}%`;
    const moveWord =
      verdict === 'steady' ? 'held about level' : change > 0 ? `rose ${pct}` : `fell ${pct}`;
    statement = `${info.label} ${moveWord} in the ${after.length} days after ${releaseName} shipped (${formatValue(info.unit, b)} before, ${formatValue(info.unit, a)} after). This shows timing, not a cause.`;
    if (isTentative) statement += ' Some of these days are still provisional in Roblox.';
  }
  return {
    ref: metricRef(projectId, info.metric),
    metric: info.metric,
    label: info.label,
    unit: info.unit,
    better: info.better,
    target: { type: 'metric', projectId, metric: info.metric },
    before: b,
    after: a,
    change,
    verdict,
    daysBefore: before.length,
    daysAfter: after.length,
    tentative: isTentative,
    statement,
  };
}
