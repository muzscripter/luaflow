import type { HealthAlertDto, HealthChartDto } from '@luaflow/contracts';
import type { MetricSeries } from '@luaflow/connections';

/**
 * Deterministic checks over Roblox analytics. Every number in an alert comes straight from the
 * data Roblox returned; nothing is estimated or invented here.
 */

export interface HealthData {
  /** ClientCrashRate15m, hourly, by PlaceVersion, last 7 days. */
  crashByVersion: MetricSeries[] | null;
  /** ClientCrashRate15m, daily, last 14 days. */
  crashDaily: MetricSeries[] | null;
  /** MemoryUsageAvg, whole period, by ServerAgeBucket, last 7 days. */
  memoryByAge: MetricSeries[] | null;
  /** OomUnexpectedExits, daily, last 14 days. */
  oomDaily: MetricSeries[] | null;
  /** ServerCrashCount, daily, last 14 days. */
  serverCrashDaily: MetricSeries[] | null;
  /** ServerFrameRateAvg, daily, last 14 days. */
  fpsDaily: MetricSeries[] | null;
  /** PeakConcurrentPlayers, daily, last 14 days. */
  playersDaily: MetricSeries[] | null;
}

export interface HealthResult {
  alerts: HealthAlertDto[];
  charts: HealthChartDto[];
}

const RISE = 1.5;
const MIN_POINTS = 6;

const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

/** Points of the first series without a breakdown (or the only series), oldest first. */
function single(series: MetricSeries[] | null) {
  const points =
    series?.find((s) => s.breakdowns.length === 0)?.points ?? series?.[0]?.points ?? [];
  return [...points].sort((a, b) => a.time.localeCompare(b.time));
}

const day = (time: string) => time.slice(5, 10);

/** Compares the last `recent` points with the ones before them. */
function recentVsBefore(points: { value: number }[], recent = 3) {
  if (points.length < recent + 4) {
    return null;
  }
  const now = mean(points.slice(-recent).map((p) => p.value)) ?? 0;
  const before = mean(points.slice(0, -recent).map((p) => p.value)) ?? 0;
  return { now, before, ratio: before > 0 ? now / before : now > 0 ? Infinity : 1 };
}

/**
 * Orders server-age buckets by the age they start at. Labels are whatever Roblox returns, so
 * this reads the first number and an h/d/m unit; unreadable labels make the check skip.
 */
export function ageHours(label: string): number | null {
  const match = /(\d+(?:\.\d+)?)\s*(m|min|minutes?|h|hr|hours?|d|days?)?/i.exec(label);
  if (!match?.[1]) {
    return null;
  }
  const value = Number(match[1]);
  const unit = (match[2] ?? 'h').toLowerCase();
  const hours = unit.startsWith('m') ? value / 60 : unit.startsWith('d') ? value * 24 : value;
  return /\+|>|over|more/i.test(label) ? hours + 0.5 : hours;
}

function crashByVersion(data: HealthData, alerts: HealthAlertDto[]): boolean {
  const versions = (data.crashByVersion ?? [])
    .map((s) => ({
      version: s.breakdowns.find((b) => b.dimension === 'PlaceVersion')?.value ?? '',
      points: s.points,
      avg: mean(s.points.map((p) => p.value)),
    }))
    .filter((v) => /^\d+$/.test(v.version) && v.points.length >= MIN_POINTS && v.avg !== null)
    .sort((a, b) => Number(a.version) - Number(b.version));
  const latest = versions.at(-1);
  const previous = versions.at(-2);
  if (!latest || !previous || latest.avg === null || previous.avg === null || previous.avg <= 0) {
    return false;
  }
  const ratio = latest.avg / previous.avg;
  if (ratio < RISE) {
    return false;
  }
  alerts.push({
    check: 'crash-rate-new-version',
    severity: ratio >= 2 ? 'high' : 'medium',
    title: `Crashes went up with place version ${latest.version}`,
    detail: `The client crash rate averaged ${round(latest.avg)} on version ${latest.version}, against ${round(previous.avg)} on version ${previous.version} (${round(ratio, 1)}x).`,
    advice: `Look at what changed in version ${latest.version}: new assets, effects or scripts that use a lot of memory are the usual cause. Run a shipLua check on the place and compare crash rates by platform in Creator Hub.`,
  });
  return true;
}

function crashTrend(data: HealthData, alerts: HealthAlertDto[], versionAlert: boolean) {
  const trend = recentVsBefore(single(data.crashDaily));
  if (!trend || versionAlert || trend.before <= 0 || trend.ratio < RISE) {
    return;
  }
  alerts.push({
    check: 'crash-rate-rising',
    severity: trend.ratio >= 2 ? 'high' : 'medium',
    title: 'Client crash rate is rising',
    detail: `The last 3 days averaged ${round(trend.now)}, against ${round(trend.before)} before that (${round(trend.ratio, 1)}x).`,
    advice:
      'Check recent updates, and whether the rise is on one platform (often phones with little memory).',
  });
}

function memoryByAge(
  data: HealthData,
  alerts: HealthAlertDto[],
  charts: HealthChartDto[],
  gaps: string[],
) {
  const buckets = (data.memoryByAge ?? []).map((s) => {
    const label = s.breakdowns.find((b) => b.dimension === 'ServerAgeBucket')?.value ?? '';
    return { label, hours: ageHours(label), value: mean(s.points.map((p) => p.value)) };
  });
  if (buckets.length === 0) {
    return;
  }
  if (buckets.some((b) => b.hours === null || b.value === null)) {
    gaps.push('Server memory by server age came back with bucket names shipLua could not order.');
    return;
  }
  const ordered = [...buckets].sort((a, b) => (a.hours ?? 0) - (b.hours ?? 0));
  charts.push({
    id: 'memory-by-age',
    title: 'Server memory by server age',
    kind: 'bar',
    unit: null,
    points: ordered.map((b) => ({ label: b.label, value: round(b.value ?? 0) })),
    markIndex: null,
    note: 'Average server memory, grouped by how long the server had been running. Healthy servers stay flat.',
  });
  if (ordered.length < 3) {
    return;
  }
  const first = ordered[0]?.value ?? 0;
  const last = ordered.at(-1)?.value ?? 0;
  let rising = 0;
  for (let i = 1; i < ordered.length; i++) {
    if ((ordered[i]?.value ?? 0) >= (ordered[i - 1]?.value ?? 0)) {
      rising++;
    }
  }
  const ratio = first > 0 ? last / first : 1;
  if (ratio >= 1.25 && rising / (ordered.length - 1) >= 0.75) {
    alerts.push({
      check: 'server-memory-grows',
      severity: ratio >= 1.5 ? 'high' : 'medium',
      title: 'Server memory keeps growing the longer a server runs',
      detail: `Servers older than ${ordered.at(-1)?.label} use ${round(ratio, 2)}x the memory of servers in their first ${ordered[0]?.label}. Memory that never comes back down usually means a leak.`,
      advice:
        'Look for connections made per player that are never disconnected, and tables keyed by player that are never cleared. shipLua checks flag both.',
    });
  }
}

function oom(data: HealthData, alerts: HealthAlertDto[]) {
  const trend = recentVsBefore(single(data.oomDaily));
  if (!trend || trend.ratio < RISE || trend.now < 3) {
    return;
  }
  alerts.push({
    check: 'oom-exits-rising',
    severity: trend.ratio >= 2 ? 'high' : 'medium',
    title: 'More players are crashing from running out of memory',
    detail: `Unexpected out-of-memory exits averaged ${round(trend.now, 1)} a day over the last 3 days, against ${round(trend.before, 1)} before.`,
    advice:
      'Reduce what loads on low-memory devices: stream large maps, lower texture sizes, and clean up effects and parts that are no longer needed.',
  });
}

function serverCrashes(data: HealthData, alerts: HealthAlertDto[]) {
  const points = single(data.serverCrashDaily).slice(-7);
  const total = points.reduce((sum, p) => sum + p.value, 0);
  if (total < 3) {
    return;
  }
  alerts.push({
    check: 'server-crashes',
    severity: total >= 10 ? 'high' : 'medium',
    title: 'Servers are crashing',
    detail: `${total} server crashes in the last ${points.length} days.`,
    advice:
      'Server crashes kick everyone in the server. Check for memory that grows with server age and for scripts that error in loops.',
  });
}

function frameRate(data: HealthData, alerts: HealthAlertDto[]) {
  const recent = mean(
    single(data.fpsDaily)
      .slice(-3)
      .map((p) => p.value),
  );
  if (recent === null || recent >= 45) {
    return;
  }
  alerts.push({
    check: 'server-frame-rate-low',
    severity: recent < 30 ? 'high' : 'medium',
    title: 'Servers are running slowly',
    detail: `Average server frame rate was ${round(recent, 1)} over the last 3 days (60 is normal).`,
    advice:
      'Look for heavy work every frame on the server: loops over all parts, physics on many unanchored parts, and remotes fired every frame.',
  });
}

function dailyChart(
  id: string,
  title: string,
  kind: 'line' | 'bar',
  series: MetricSeries[] | null,
  note: string | null,
): HealthChartDto | null {
  const points = single(series);
  if (points.length === 0) {
    return null;
  }
  return {
    id,
    title,
    kind,
    unit: null,
    points: points.map((p) => ({ label: day(p.time), value: round(p.value) })),
    markIndex: null,
    note,
  };
}

export function analyzeHealth(data: HealthData): HealthResult & { gaps: string[] } {
  const alerts: HealthAlertDto[] = [];
  const charts: HealthChartDto[] = [];
  const gaps: string[] = [];
  const versionAlert = crashByVersion(data, alerts);
  crashTrend(data, alerts, versionAlert);
  memoryByAge(data, alerts, charts, gaps);
  oom(data, alerts);
  serverCrashes(data, alerts);
  frameRate(data, alerts);

  const extra = [
    dailyChart('crash-rate', 'Client crash rate', 'line', data.crashDaily, null),
    dailyChart('oom-exits', 'Out-of-memory exits per day', 'bar', data.oomDaily, null),
    dailyChart('server-crashes', 'Server crashes per day', 'bar', data.serverCrashDaily, null),
    dailyChart(
      'server-fps',
      'Server frame rate',
      'line',
      data.fpsDaily,
      '60 is the normal server rate.',
    ),
    dailyChart('players', 'Peak concurrent players', 'line', data.playersDaily, null),
  ].filter((chart): chart is HealthChartDto => chart !== null);
  const order = { high: 0, medium: 1, low: 2 };
  alerts.sort((a, b) => order[a.severity] - order[b.severity]);
  return { alerts, charts: [...extra.slice(0, 1), ...charts, ...extra.slice(1)], gaps };
}
