import type { InsightMetricDto, ProjectDto, ReleaseImpactDto } from '@luaflow/contracts';

/*
 * Update autopilot: a pre-flight before an update ships, and a 24-hour watch after. Both read
 * data shipLua already has. The watch only advises a rollback; it never rolls anything back,
 * because shipLua has no write access to a live game (and should not).
 */

export type CheckState = 'good' | 'watch' | 'fix' | 'unknown';

export interface PreflightCheck {
  id: 'review' | 'crashes' | 'abtest';
  title: string;
  state: CheckState;
  detail: string;
}

export interface PreflightInput {
  project: Pick<ProjectDto, 'lastAudit' | 'openFindings'>;
  /** The game's crash-rate metric from Insights; undefined while unknown. */
  crashes: InsightMetricDto | null | undefined;
  /** Running A/B tests for this game; null when unknown. */
  runningTests: number | null;
  now: number;
}

const DAY = 86_400_000;
const HOUR = 3_600_000;
const STALE_REVIEW_DAYS = 7;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function reviewCheck(input: PreflightInput): PreflightCheck {
  const audit = input.project.lastAudit;
  const serious = input.project.openFindings.CRITICAL + input.project.openFindings.HIGH;
  const base = { id: 'review' as const, title: 'Code review' };
  if (!audit?.finishedAt) {
    return {
      ...base,
      state: 'watch',
      detail: 'No code review yet. Run “Check this place” in the Studio plugin before you publish.',
    };
  }
  if (serious > 0) {
    return {
      ...base,
      state: 'fix',
      detail: `${plural(serious, 'serious problem')} still open from the last review. Fix or accept them first.`,
    };
  }
  const days = Math.floor((input.now - Date.parse(audit.finishedAt)) / DAY);
  if (days > STALE_REVIEW_DAYS) {
    return {
      ...base,
      state: 'watch',
      detail: `The last review is ${days} days old. Check the place again so it covers this update.`,
    };
  }
  return { ...base, state: 'good', detail: 'Reviewed recently, with no serious problems open.' };
}

function crashCheck(input: PreflightInput): PreflightCheck {
  const base = { id: 'crashes' as const, title: 'Crash risk' };
  const metric = input.crashes;
  if (metric === undefined) return { ...base, state: 'unknown', detail: 'Reading crash numbers.' };
  if (!metric || metric.recent === null) {
    return {
      ...base,
      state: 'unknown',
      detail:
        'Roblox has no crash numbers for this game yet, so the watch after release has nothing to compare.',
    };
  }
  if (metric.trend === 'worse') {
    return {
      ...base,
      state: 'watch',
      detail:
        'Crashes already went up this week. Shipping now makes it hard to tell whether the update made it worse.',
    };
  }
  return {
    ...base,
    state: 'good',
    detail: 'Crashes are steady, so a change after release will stand out.',
  };
}

function abCheck(input: PreflightInput): PreflightCheck {
  const base = { id: 'abtest' as const, title: 'A/B test' };
  if (input.runningTests === null) {
    return { ...base, state: 'unknown', detail: 'Checking for running A/B tests.' };
  }
  if (input.runningTests > 0) {
    return {
      ...base,
      state: 'watch',
      detail: `${plural(input.runningTests, 'A/B test is', 'A/B tests are')} running. This update can skew the results: note the date, or finish the test first.`,
    };
  }
  return {
    ...base,
    state: 'good',
    detail:
      'Nothing running. If one change is risky, ship it to half the players first as an A/B test.',
  };
}

export function preflight(input: PreflightInput): PreflightCheck[] {
  return [reviewCheck(input), crashCheck(input), abCheck(input)];
}

/** "Ready to ship", "Check first" or "Fix first", from the worst check. */
export function preflightVerdict(checks: readonly PreflightCheck[]): CheckState {
  if (checks.some((c) => c.state === 'fix')) return 'fix';
  if (checks.some((c) => c.state === 'watch')) return 'watch';
  if (checks.every((c) => c.state === 'unknown')) return 'unknown';
  return 'good';
}

// ── The 24-hour watch ──

export const WATCH_HOURS = 24;
/** Players down this much against the same hours a day earlier is worth a rollback look. */
const DROP = 0.15;
/** Fewer hours than this is too early to call. */
const MIN_HOURS = 3;

export interface WatchInput {
  releasedAt: string;
  hourly: readonly { at: string; avg: number }[];
  impact: ReleaseImpactDto | null | undefined;
  now: number;
}

export interface Watch {
  /** Hours since release, capped at 24. */
  hours: number;
  done: boolean;
  /** Average players in the hours since release, and in the same hours one day before. */
  after: number | null;
  before: number | null;
  change: number | null;
  crashesWorse: boolean;
  verdict: 'early' | 'steady' | 'up' | 'drop' | 'no_data';
  /** Plain advice; a rollback is only ever suggested. */
  advice: string;
}

const avg = (values: readonly number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

export function watchUpdate(input: WatchInput): Watch {
  const released = Date.parse(input.releasedAt);
  const elapsed = Math.max(0, input.now - released);
  const hours = Math.min(WATCH_HOURS, Math.floor(elapsed / HOUR));
  const end = released + hours * HOUR;
  const inWindow = (from: number, to: number) =>
    input.hourly.filter((h) => {
      const t = Date.parse(h.at);
      return t >= from && t < to;
    });
  const afterRows = inWindow(released, end);
  // The same clock hours one day earlier, so the time of day matches.
  const beforeRows = inWindow(released - DAY, end - DAY);
  const after = avg(afterRows.map((h) => h.avg));
  const before = avg(beforeRows.map((h) => h.avg));
  const change = after !== null && before !== null && before > 0 ? (after - before) / before : null;
  const crashesWorse =
    input.impact?.rows.some((r) => r.metric === 'ClientCrashRate15m' && r.verdict === 'worse') ??
    false;

  const base = { hours, done: hours >= WATCH_HOURS, after, before, change, crashesWorse };
  if (crashesWorse) {
    return {
      ...base,
      verdict: 'drop',
      advice:
        'Crashes went up after this update. Consider rolling back to the previous version in Creator Hub while you look into it.',
    };
  }
  if (hours < MIN_HOURS) {
    return {
      ...base,
      verdict: 'early',
      advice: 'Watching. The first numbers are in after about 3 hours.',
    };
  }
  if (change === null) {
    return {
      ...base,
      verdict: 'no_data',
      advice:
        'shipLua has no hourly player readings around this update, so it cannot compare. Start recording on the Live pulse.',
    };
  }
  if (change <= -DROP) {
    return {
      ...base,
      verdict: 'drop',
      advice: `Players are down ${Math.round(-change * 100)}% on the same hours yesterday. If nothing else explains it (a holiday, an outage, an ad that ended), consider rolling back in Creator Hub.`,
    };
  }
  if (change >= DROP) {
    return {
      ...base,
      verdict: 'up',
      advice: 'Players are up on the same hours yesterday. Keep it.',
    };
  }
  return {
    ...base,
    verdict: 'steady',
    advice: 'Players look steady against the same hours yesterday. No rollback needed.',
  };
}

/** Whether the watch still applies: released within the last 3 days (24 h watch plus a summary). */
export function isWatchable(releasedAt: string | null, now: number): releasedAt is string {
  return (
    releasedAt !== null && now - Date.parse(releasedAt) < 3 * DAY && Date.parse(releasedAt) <= now
  );
}
