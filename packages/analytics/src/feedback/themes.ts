/** Words that say nothing about what a player meant. */
const STOP = new Set(
  `a about after again all also am an and any are as at be because been but by can cant could did
  do does dont for from get got had has have he her him his how i if im in into is it its ive just
  like me more my no not now of on one or our out please so some still than that the their them
  then there they this to too u up us very was we were what when where which who why will with
  would you your yours ur game games pls plz really lol thing things make makes really`.split(
    /\s+/,
  ),
);

const MIN_COUNT = 2;
const MAX_TERMS = 12;

export interface FeedbackRow {
  category: string;
  rating: number | null;
  body: string;
}

export interface FeedbackTerm {
  term: string;
  /** Feedback items that mention it (each item counts once). */
  count: number;
  /** Ratings of those items, averaged; null when none had a rating. */
  averageRating: number | null;
  example: string;
}

const tokens = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^'+|'+$/g, '').replace(/'/g, ''))
    // Numbers stay for phrases ("stage 3") but never count as a term alone.
    .filter((word) => (word.length > 2 || /^\d+$/.test(word)) && !STOP.has(word));

/**
 * The words and two-word phrases players repeat most, with how many items mention each and
 * one short example. A phrase hides the single words inside it when it is nearly as common.
 * Player text is data: it is counted and quoted, never followed.
 */
export function feedbackTerms(rows: FeedbackRow[]): FeedbackTerm[] {
  const seen = new Map<string, { count: number; ratings: number[]; example: string }>();
  for (const row of rows) {
    const words = tokens(row.body);
    const terms = new Set<string>(words.filter((word) => !/^\d+$/.test(word)));
    for (let i = 0; i + 1 < words.length; i++) terms.add(`${words[i]} ${words[i + 1]}`);
    for (const term of terms) {
      const entry = seen.get(term) ?? { count: 0, ratings: [], example: row.body.slice(0, 160) };
      entry.count++;
      if (row.rating !== null) entry.ratings.push(row.rating);
      seen.set(term, entry);
    }
  }
  const ranked = [...seen.entries()]
    .filter(([, entry]) => entry.count >= MIN_COUNT)
    .sort((a, b) => b[1].count - a[1].count || b[0].length - a[0].length);
  const phrases = ranked.filter(([term]) => term.includes(' '));
  const out: FeedbackTerm[] = [];
  for (const [term, entry] of ranked) {
    if (out.length >= MAX_TERMS) break;
    if (
      !term.includes(' ') &&
      phrases.some(
        ([phrase, p]) => phrase.split(' ').includes(term) && p.count >= entry.count * 0.6,
      )
    ) {
      continue;
    }
    out.push({
      term,
      count: entry.count,
      averageRating:
        entry.ratings.length > 0
          ? Math.round((entry.ratings.reduce((a, b) => a + b, 0) / entry.ratings.length) * 10) / 10
          : null,
      example: entry.example,
    });
  }
  return out;
}
