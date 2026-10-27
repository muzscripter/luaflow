import type { AgentScheduleDto } from '@luaflow/contracts';

const HOUR_MS = 3_600_000;

/** Mirrors SCHEDULE_INTERVAL_MS in @luaflow/agents, which decides when runs actually start. */
const INTERVAL_MS: Record<Exclude<AgentScheduleDto, 'NONE'>, number> = {
  HOURLY: HOUR_MS,
  DAILY: 24 * HOUR_MS,
  WEEKLY: 7 * 24 * HOUR_MS,
};

/**
 * The earliest moment the next scheduled run can start: one interval after the last run, or now
 * when it has never run or is overdue (it then starts on the worker's next check).
 */
export function nextRunAt(
  schedule: Exclude<AgentScheduleDto, 'NONE'>,
  lastRunAt: Date | null,
  now: Date,
): string {
  const due = lastRunAt ? lastRunAt.getTime() + INTERVAL_MS[schedule] : now.getTime();
  return new Date(Math.max(due, now.getTime())).toISOString();
}
