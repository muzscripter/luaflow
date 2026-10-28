import {
  CCU_MILESTONES,
  CONTRIBUTION_KINDS,
  type ContributionDayDto,
  type ContributionKind,
} from '@luaflow/contracts';

const DAY_MS = 86_400_000;

export const dayKey = (date: Date) => date.toISOString().slice(0, 10);

/** Every day from `from` to `to` (inclusive, UTC), with zero for days without activity. */
export function fillDays(
  rows: { day: string; count: number }[],
  from: Date,
  to: Date,
): ContributionDayDto[] {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.day, (counts.get(row.day) ?? 0) + row.count);
  const days: ContributionDayDto[] = [];
  for (let t = Date.parse(dayKey(from)); t <= Date.parse(dayKey(to)); t += DAY_MS) {
    const day = dayKey(new Date(t));
    days.push({ day, count: counts.get(day) ?? 0 });
  }
  return days;
}

/**
 * Streaks over consecutive active days. The current streak still counts when today has no
 * activity yet but yesterday did, so it does not reset at midnight.
 */
export function streaks(days: ContributionDayDto[]): { current: number; longest: number } {
  let longest = 0;
  let run = 0;
  for (const day of days) {
    run = day.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let current = 0;
  let index = days.length - 1;
  if (index >= 0 && days[index]?.count === 0) index -= 1;
  while (index >= 0 && (days[index]?.count ?? 0) > 0) {
    current += 1;
    index -= 1;
  }
  return { current, longest };
}

export function emptyByKind(): Record<ContributionKind, number> {
  return Object.fromEntries(CONTRIBUTION_KINDS.map((kind) => [kind, 0])) as Record<
    ContributionKind,
    number
  >;
}

/** The first day each player-count milestone was reached, from daily peaks (oldest first). */
export function ccuMilestones(
  history: { day: string; peak: number }[],
): { threshold: number; reachedOn: string | null }[] {
  return CCU_MILESTONES.map((threshold) => ({
    threshold,
    reachedOn: history.find((point) => point.peak >= threshold)?.day ?? null,
  }));
}
