import type { AgentSchedule } from '@luaflow/db';

const HOUR_MS = 3_600_000;

/** How often a scheduled agent runs. NONE never runs on its own. */
export const SCHEDULE_INTERVAL_MS: Record<AgentSchedule, number | null> = {
  NONE: null,
  HOURLY: HOUR_MS,
  DAILY: 24 * HOUR_MS,
  WEEKLY: 7 * 24 * HOUR_MS,
};

/** The latest moment a run must have started by, for the agent to be up to date at `now`. */
export function dueBefore(schedule: AgentSchedule, now: Date): Date | null {
  const interval = SCHEDULE_INTERVAL_MS[schedule];
  return interval === null ? null : new Date(now.getTime() - interval);
}

/** A stable key for one schedule period, so replicas never start the same run twice. */
export function scheduleBucket(schedule: AgentSchedule, now: Date): string {
  const interval = SCHEDULE_INTERVAL_MS[schedule] ?? HOUR_MS;
  return String(Math.floor(now.getTime() / interval));
}
