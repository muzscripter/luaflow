import type { WhatsNewItem } from '@luaflow/contracts';

const DAY_MS = 86_400_000;

/**
 * The notes to show on Home: those from the last 7 days, newest first, at most `max`. When none
 * is that recent, the latest `max` instead, so the card is never empty while notes exist.
 * `thisWeek` is false when that fallback was used, so the card can title it accordingly.
 */
export function pickRecentNotes(
  items: WhatsNewItem[],
  now: number,
  max = 3,
): { notes: WhatsNewItem[]; thisWeek: boolean } {
  const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date));
  const cutoff = now - 7 * DAY_MS;
  const recent = sorted.filter((item) => {
    const at = Date.parse(`${item.date}T00:00:00Z`);
    return Number.isFinite(at) && at >= cutoff;
  });
  const thisWeek = recent.length > 0;
  return { notes: (thisWeek ? recent : sorted).slice(0, max), thisWeek };
}

/** ISO 8601 week of a moment, like `2026-W45`, so a dismissal lasts until the week turns. */
export function isoWeekKey(now: number): string {
  const date = new Date(now);
  const day = (date.getUTCDay() + 6) % 7;
  // The Thursday of this week decides which year the week belongs to.
  const thursday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  thursday.setUTCDate(thursday.getUTCDate() - day + 3);
  const year = thursday.getUTCFullYear();
  const dayOfYear = Math.round((thursday.getTime() - Date.UTC(year, 0, 1)) / DAY_MS);
  return `${year}-W${String(1 + Math.floor(dayOfYear / 7)).padStart(2, '0')}`;
}
