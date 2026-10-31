import {
  MIN_COVERAGE,
  SMALL_FLOOR,
  growthScore,
  percentChange,
  type GrowthBasis,
} from './scoring.js';

const DAY = 86_400_000;

/** The fields trend selection reads from a tracked game. */
export interface TrendRow {
  universeId: string;
  avg1: number | null;
  prior1: number | null;
  avg7: number | null;
  prior7: number | null;
  coverage7: number | null;
  opportunity: number | null;
  robloxCreatedAt: Date | null;
  robloxUpdatedAt: Date | null;
  tags: string[];
}

/** Created within a year or updated within 30 days: a live game, not an old one drifting. */
export function isFresh(row: TrendRow, now: Date): boolean {
  const created = row.robloxCreatedAt ? now.getTime() - row.robloxCreatedAt.getTime() : Infinity;
  const updated = row.robloxUpdatedAt ? now.getTime() - row.robloxUpdatedAt.getTime() : Infinity;
  return created <= 365 * DAY || updated <= 30 * DAY;
}

/** The numbers a row is compared on for a basis. */
export function windowOf(row: TrendRow, basis: GrowthBasis) {
  return basis === '7d'
    ? { now: row.avg7, prior: row.prior7 }
    : { now: row.avg1, prior: row.prior1 };
}

/**
 * Rising games for Trend insights, mega games excluded. Weekly: at least 25 average players,
 * enough coverage, growing week over week and fresh, ranked by opportunity score with growth as
 * the tiebreak. With no comparable week anywhere yet, the same rules on today against yesterday
 * ("early", basis 24h), ranked by growth.
 */
export function trendRising<T extends TrendRow>(
  rows: readonly T[],
  now: Date,
  megaAvg: number,
): { basis: GrowthBasis; rows: T[] } {
  const live = rows.filter((r) => isFresh(r, now) && (r.avg7 ?? r.avg1 ?? 0) < megaAvg);
  const weekly = live.filter(
    (r) =>
      r.avg7 !== null &&
      r.prior7 !== null &&
      r.avg7 >= SMALL_FLOOR &&
      (r.coverage7 ?? 0) >= MIN_COVERAGE &&
      r.avg7 > r.prior7,
  );
  if (weekly.length > 0) {
    weekly.sort(
      (a, b) =>
        (b.opportunity ?? 0) - (a.opportunity ?? 0) ||
        growthScore(b.avg7 ?? 0, b.prior7 ?? 0) - growthScore(a.avg7 ?? 0, a.prior7 ?? 0),
    );
    return { basis: '7d', rows: weekly };
  }
  const daily = live.filter(
    (r) => r.avg1 !== null && r.prior1 !== null && r.avg1 >= SMALL_FLOOR && r.avg1 > r.prior1,
  );
  daily.sort(
    (a, b) => growthScore(b.avg1 ?? 0, b.prior1 ?? 0) - growthScore(a.avg1 ?? 0, a.prior1 ?? 0),
  );
  return { basis: '24h', rows: daily };
}

/** A theme needs this many rising games for a "Rising in" section. */
export const MIN_THEME_RISING = 4;
export const MAX_THEMES = 6;
export const CARDS_PER_THEME = 5;

export interface ThemeGroup<T> {
  theme: string;
  change: number | null;
  games: number;
  players: number;
  /** The best CARDS_PER_THEME, for display. */
  rows: T[];
  /** Every rising game with the tag, for totals and series. */
  members: T[];
}

/**
 * Rising games grouped by theme tag: themes with at least MIN_THEME_RISING games, the
 * MAX_THEMES with the largest summed growth, each keeping its best CARDS_PER_THEME in rank order.
 */
export function groupThemes<T extends TrendRow>(
  rising: readonly T[],
  basis: GrowthBasis,
): ThemeGroup<T>[] {
  const by = new Map<string, T[]>();
  for (const row of rising) {
    for (const tag of row.tags) by.set(tag, [...(by.get(tag) ?? []), row]);
  }
  return [...by.entries()]
    .filter(([, rows]) => rows.length >= MIN_THEME_RISING)
    .map(([theme, rows]) => {
      const now = rows.reduce((sum, r) => sum + (windowOf(r, basis).now ?? 0), 0);
      const prior = rows.reduce((sum, r) => sum + (windowOf(r, basis).prior ?? 0), 0);
      return {
        theme,
        change: percentChange(now, prior),
        games: rows.length,
        players: Math.round(now),
        rows: rows.slice(0, CARDS_PER_THEME),
        members: rows,
        score: growthScore(now, prior),
      };
    })
    .sort((a, b) => b.score - a.score || a.theme.localeCompare(b.theme))
    .slice(0, MAX_THEMES)
    .map((g) => ({
      theme: g.theme,
      change: g.change,
      games: g.games,
      players: g.players,
      rows: g.rows,
      members: g.members,
    }));
}
