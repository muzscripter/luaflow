/**
 * Theme tags for Market games, from their public name and description. Words and word pairs are
 * scored by TF-IDF across every tracked game, with a synonym map folding variants into one theme
 * (bike, bmx, cycling → biking). A tag must be shared by a few games to be a theme at all, so a
 * game's own name never becomes one. Pure: the collector stores the text, a nightly job tags.
 */

export const TAGS_PER_GAME = 3;
/** A term needs this many games before it can be a theme. */
export const MIN_THEME_GAMES = 3;

/** Variants → theme. Keys are single words or "word word" pairs after normalising. */
export const SYNONYMS: Readonly<Record<string, string>> = {
  bike: 'biking',
  bikes: 'biking',
  bmx: 'biking',
  cycling: 'biking',
  bicycle: 'biking',
  biking: 'biking',
  wheelie: 'wheelie',
  wheelies: 'wheelie',
  car: 'driving',
  cars: 'driving',
  drive: 'driving',
  driving: 'driving',
  racing: 'driving',
  race: 'driving',
  drift: 'driving',
  brainrot: 'brainrot',
  'brain rot': 'brainrot',
  brainrots: 'brainrot',
  tycoon: 'tycoon',
  tycoons: 'tycoon',
  obby: 'obby',
  obbies: 'obby',
  parkour: 'obby',
  escape: 'escape',
  rng: 'rng',
  'tower defense': 'tower defense',
  td: 'tower defense',
  simulator: 'simulator',
  sim: 'simulator',
  horror: 'horror',
  scary: 'horror',
  anime: 'anime',
  roleplay: 'roleplay',
  rp: 'roleplay',
  fishing: 'fishing',
  fish: 'fishing',
  pet: 'pets',
  pets: 'pets',
};

/** Words that say nothing about what a game is. */
const STOPWORDS = new Set(
  `a an and are as at be but by can come do for from get go has have here how if in into is it its
  join just like make more my new no not now of on one or our out play played player players
  playing so the their them then there these they this to up us was we what when where which who
  will with you your all any best big free fun game games get got here hot just let lets made most
  much need only other over own really see some still such than that too very via way well
  roblox update updated updates upd release released beta alpha version v1 v2 v3 x2 x3 x5 x10
  official group discord like favorite favourite thumbs please thanks thank code codes
  day days week weekly event events season part chapter`.split(/\s+/),
);

const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\u{FE0F}\u{200D}]/gu;
/** "[UPD]", "(NEW!)", "【EVENT】" and similar badges at any position. */
const BADGES = /[[(【{][^\])】}]{0,24}[\])】}]/g;

export function tokens(text: string): string[] {
  return text
    .replace(EMOJI, ' ')
    .replace(BADGES, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !STOPWORDS.has(w));
}

/** Unigrams and bigrams with synonyms folded in; a pair that is a theme replaces its words. */
export function terms(text: string): string[] {
  const words = tokens(text);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const pair = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : null;
    if (pair && SYNONYMS[pair]) {
      out.push(SYNONYMS[pair]);
      i++;
      continue;
    }
    const word = words[i] ?? '';
    out.push(SYNONYMS[word] ?? word);
    if (pair) out.push(pair);
  }
  return out;
}

export interface TagInput {
  id: string;
  name: string;
  description: string | null;
}

/**
 * The top tags of each game. The name counts twice as much as the description, known themes
 * get a boost, and terms in fewer than MIN_THEME_GAMES games or in over half of them are dropped.
 */
export function computeTags(games: readonly TagInput[]): Map<string, string[]> {
  const counts = games.map((g) => {
    const tf = new Map<string, number>();
    for (const t of terms(g.name)) tf.set(t, (tf.get(t) ?? 0) + 2);
    for (const t of terms((g.description ?? '').slice(0, 1000))) tf.set(t, (tf.get(t) ?? 0) + 1);
    return tf;
  });
  const df = new Map<string, number>();
  for (const tf of counts) for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const known = new Set(Object.values(SYNONYMS));
  const n = games.length;
  const result = new Map<string, string[]>();
  games.forEach((g, index) => {
    const tf = counts[index] ?? new Map<string, number>();
    const scored: [string, number][] = [];
    for (const [t, f] of tf) {
      const d = df.get(t) ?? 0;
      if (d < MIN_THEME_GAMES || d > n / 2) continue;
      const score = Math.log(1 + f) * Math.log(n / d) * (known.has(t) ? 2 : 1);
      scored.push([t, score]);
    }
    scored.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    // A pair already covered by one of its own words adds nothing.
    const tags: string[] = [];
    for (const [t] of scored) {
      if (tags.length >= TAGS_PER_GAME) break;
      if (tags.some((kept) => kept.split(' ').includes(t) || t.split(' ').includes(kept))) continue;
      tags.push(t);
    }
    result.set(g.id, tags);
  });
  return result;
}
