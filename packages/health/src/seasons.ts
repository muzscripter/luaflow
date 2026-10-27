/**
 * Dates Roblox players play around, for "nothing is planned for Halloween" checks. Fixed dates
 * plus the two that move (Easter, US Thanksgiving). Lead time is how early a check speaks up.
 */
export interface Season {
  key: string;
  name: string;
  /** Words that mark an event or release as being for this season. */
  words: string[];
  date: (year: number) => string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const fixed = (month: number, day: number) => (year: number) => `${year}-${pad(month)}-${pad(day)}`;

/** Gregorian Easter Sunday (anonymous algorithm). */
export function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Fourth Thursday of November. */
export function thanksgiving(year: number): string {
  const first = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  const offset = (4 - first + 7) % 7;
  return `${year}-11-${pad(1 + offset + 21)}`;
}

export const SEASONS: readonly Season[] = [
  { key: 'new_year', name: 'New Year', words: ['new year', 'countdown'], date: fixed(1, 1) },
  { key: 'valentines', name: 'Valentine’s Day', words: ['valentine', 'love'], date: fixed(2, 14) },
  { key: 'easter', name: 'Easter', words: ['easter', 'egg hunt', 'spring'], date: easter },
  { key: 'summer', name: 'summer break', words: ['summer'], date: fixed(6, 20) },
  { key: 'back_to_school', name: 'back to school', words: ['school'], date: fixed(9, 1) },
  {
    key: 'halloween',
    name: 'Halloween',
    words: ['halloween', 'spooky', 'haunted', 'pumpkin'],
    date: fixed(10, 31),
  },
  {
    key: 'thanksgiving',
    name: 'Thanksgiving',
    words: ['thanksgiving', 'harvest'],
    date: thanksgiving,
  },
  {
    key: 'christmas',
    name: 'Christmas',
    words: ['christmas', 'winter', 'holiday', 'xmas', 'snow'],
    date: fixed(12, 25),
  },
];

/** How far ahead a season is mentioned, in days. */
export const SEASON_LEAD_DAYS = 28;

const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/** Seasons from today up to the lead time, nearest first. */
export function upcomingSeasons(today: string): { season: Season; date: string; days: number }[] {
  const year = Number(today.slice(0, 4));
  const out: { season: Season; date: string; days: number }[] = [];
  for (const season of SEASONS) {
    for (const y of [year, year + 1]) {
      const date = season.date(y);
      const days = daysBetween(today, date);
      if (days >= 0 && days <= SEASON_LEAD_DAYS) out.push({ season, date, days });
    }
  }
  return out.sort((a, b) => a.days - b.days);
}

/** True when a planned event or release name or window covers the season. */
export function covers(
  season: Season,
  date: string,
  item: { name: string; from: string | null; to: string | null },
): boolean {
  const name = item.name.toLowerCase();
  if (season.words.some((word) => name.includes(word))) return true;
  if (!item.from || !item.to) return false;
  // An event running over the day itself counts, whatever it is called.
  return item.from <= date && item.to >= date;
}
