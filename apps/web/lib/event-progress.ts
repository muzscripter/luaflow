const shortDate = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const pad = (value: number) => String(value).padStart(2, '0');

// Kept local (not from work.ts) so the copy stays a pure module with no app imports.
const localToday = (now: Date) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const daysFrom = (today: string, date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
const formatDay = (date: string) => shortDate.format(new Date(`${date}T00:00:00Z`));

type Readiness = { total: number; done: number; blocked: number; overdue: number };

/** The deadline clause: a past date is the oldest overdue task, not a "next" one. */
export function deadlineClause(nextDeadline: string | null, now: Date): string {
  if (!nextDeadline) return '';
  const days = daysFrom(localToday(now), nextDeadline);
  if (days < 0) return `oldest overdue since ${formatDay(nextDeadline)}`;
  if (days === 0) return 'next due today';
  return `next due ${formatDay(nextDeadline)}`;
}

/** "3 of 8 done, 2 blocked, 1 overdue, oldest overdue since Oct 27". Zero counts are left out. */
export function progressCopy(
  readiness: Readiness,
  nextDeadline: string | null,
  now = new Date(),
): string {
  if (readiness.total === 0) return 'No prep tasks yet';
  const parts = [`${readiness.done} of ${readiness.total} done`];
  if (readiness.blocked > 0) parts.push(`${readiness.blocked} blocked`);
  if (readiness.overdue > 0) parts.push(`${readiness.overdue} overdue`);
  const clause = deadlineClause(nextDeadline, now);
  if (clause) parts.push(clause);
  return parts.join(', ');
}
