import type { ReleaseDto, ReleaseImpactDto } from '@luaflow/contracts';

/*
 * The live game pulse: players-now over time from Market's stored readings, with a dashed line
 * where an update shipped, and "since update" from the release impact. Pure, so tested alone.
 */

export interface PulsePoint {
  date: string;
  value: number;
}

export interface PulseMarker {
  x: string;
  label: string;
}

export interface PulseInput {
  hourly: readonly { at: string; avg: number }[];
  daily: readonly { day: string; avg: number }[];
  /** The live count right now, appended as the last point when newer than the readings. */
  now: { at: string; playing: number } | null;
  releases: readonly Pick<ReleaseDto, 'name' | 'releasedAt'>[];
  /** Roblox's own "updated" times (Market milestones), for updates shipped outside shipLua. */
  robloxUpdates: readonly string[];
}

export interface Pulse {
  points: PulsePoint[];
  markers: PulseMarker[];
  grain: 'hour' | 'day';
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const DAYS_SHOWN = 30;

/** The row date closest to `at`, if `at` falls inside the chart (within one step of an edge). */
function snap(points: readonly PulsePoint[], at: number, step: number): string | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  if (at < Date.parse(first.date) - step || at > Date.parse(last.date) + step) return null;
  let best = first;
  for (const p of points) {
    if (Math.abs(Date.parse(p.date) - at) < Math.abs(Date.parse(best.date) - at)) best = p;
  }
  return best.date;
}

export function buildPulse(input: PulseInput): Pulse {
  const hourly = input.hourly.length > 1;
  const step = hourly ? HOUR : DAY;
  const points: PulsePoint[] = hourly
    ? input.hourly.map((h) => ({ date: new Date(h.at).toISOString(), value: Math.round(h.avg) }))
    : input.daily
        .slice(-DAYS_SHOWN)
        .map((d) => ({ date: `${d.day}T00:00:00.000Z`, value: Math.round(d.avg) }));
  const last = points.at(-1);
  if (input.now && (!last || Date.parse(input.now.at) - Date.parse(last.date) >= step / 2)) {
    points.push({ date: new Date(input.now.at).toISOString(), value: input.now.playing });
  }

  const markers: PulseMarker[] = [];
  const add = (iso: string, label: string) => {
    const x = snap(points, Date.parse(iso), step);
    if (x && !markers.some((m) => m.x === x)) markers.push({ x, label });
  };
  for (const release of input.releases) {
    if (release.releasedAt) add(release.releasedAt, release.name);
  }
  for (const at of input.robloxUpdates) add(at, 'Roblox update');
  return { points, markers, grain: hourly ? 'hour' : 'day' };
}

/** The newest shipped release, which "since update" is about. */
export function latestShipped<T extends Pick<ReleaseDto, 'releasedAt'>>(
  releases: readonly T[],
): T | null {
  let best: T | null = null;
  for (const r of releases) {
    if (!r.releasedAt) continue;
    if (!best?.releasedAt || Date.parse(r.releasedAt) > Date.parse(best.releasedAt)) best = r;
  }
  return best;
}

const SINCE_METRICS = ['ForwardD1Retention', 'DailyActiveUsers', 'ClientCrashRate15m'] as const;
const SHORT: Record<(typeof SINCE_METRICS)[number], string> = {
  ForwardD1Retention: 'D1',
  DailyActiveUsers: 'Players a day',
  ClientCrashRate15m: 'Crashes',
};

export interface SinceUpdate {
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

/**
 * "Since update: D1 +3 pts" from the release impact. Shares move in points, counts in percent.
 * Null when Roblox has fewer than 3 days on either side: no number beats a noisy one.
 */
export function sinceUpdate(impact: ReleaseImpactDto | null | undefined): SinceUpdate | null {
  if (!impact || impact.unavailable) return null;
  for (const id of SINCE_METRICS) {
    const row = impact.rows.find((r) => r.metric === id);
    if (!row || row.verdict === 'not_enough_data' || row.before === null || row.after === null) {
      continue;
    }
    const diff = row.after - row.before;
    const body =
      row.unit === 'share' || row.unit === 'percent'
        ? `${diff >= 0 ? '+' : '−'}${Math.abs(Math.round(diff * (row.unit === 'share' ? 100 : 1) * 10) / 10)} pts`
        : row.change === null
          ? null
          : `${row.change >= 0 ? '+' : '−'}${Math.abs(Math.round(row.change * 100))}%`;
    if (!body) continue;
    const tone = row.verdict === 'steady' ? 'neutral' : row.verdict === 'better' ? 'good' : 'bad';
    return { text: `Since “${impact.release.name}”: ${SHORT[id]} ${body}`, tone };
  }
  return null;
}
