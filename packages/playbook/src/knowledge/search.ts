import type { InsightMetricId } from '@luaflow/contracts';
import { KNOWLEDGE_ENTRIES } from './entries/index.js';
import type { KnowledgeDomainId, KnowledgeEntry, KnowledgeGenre } from './types.js';

export interface KnowledgeSearch {
  /** Free words, e.g. "why did players drop after the update". */
  query?: string | undefined;
  domain?: KnowledgeDomainId | undefined;
  /** Keeps entries for this genre and entries that apply to any game. */
  genre?: KnowledgeGenre | undefined;
  metric?: InsightMetricId | undefined;
  limit?: number | undefined;
}

export interface KnowledgeHit {
  entry: KnowledgeEntry;
  score: number;
}

/** Words that mean the same thing to a Roblox developer, folded to one search term. */
const SYNONYMS: Record<string, string> = {
  d1: 'retention',
  d7: 'retention',
  d30: 'retention',
  retain: 'retention',
  churn: 'retention',
  comeback: 'retention',
  ccu: 'concurrent',
  dau: 'active',
  mau: 'active',
  arppu: 'revenue',
  arpu: 'revenue',
  arpdau: 'revenue',
  money: 'revenue',
  earn: 'revenue',
  robux: 'revenue',
  monetize: 'monetization',
  monetise: 'monetization',
  gamepass: 'pass',
  gamepasses: 'pass',
  devproduct: 'product',
  ftue: 'onboarding',
  tutorial: 'onboarding',
  newbie: 'onboarding',
  drop: 'decline',
  dropped: 'decline',
  dropping: 'decline',
  fell: 'decline',
  fall: 'decline',
  falling: 'decline',
  dip: 'decline',
  lost: 'decline',
  losing: 'decline',
  down: 'decline',
  rfy: 'recommend',
  algorithm: 'recommend',
  algo: 'recommend',
  recommendation: 'recommend',
  recommended: 'recommend',
  thumbnail: 'thumbnail',
  icon: 'thumbnail',
  ptr: 'playthrough',
  ab: 'experiment',
  test: 'experiment',
  lag: 'performance',
  fps: 'performance',
  crash: 'performance',
  crashes: 'performance',
  kid: 'age',
  kids: 'age',
  teen: 'age',
  teens: 'age',
  demographic: 'audience',
  demographics: 'audience',
  competitor: 'competition',
  competitors: 'competition',
  rival: 'competition',
  egg: 'random',
  crate: 'random',
  gacha: 'random',
  lootbox: 'random',
  pity: 'random',
  discord: 'community',
  youtuber: 'creator',
  influencer: 'creator',
  inflation: 'economy',
  currency: 'economy',
  battlepass: 'season',
};

const STOP = new Set([
  'the',
  'and',
  'for',
  'with',
  'why',
  'how',
  'what',
  'our',
  'are',
  'did',
  'does',
  'was',
  'its',
  'this',
  'that',
  'from',
  'into',
  'game',
  'games',
  'roblox',
  'players',
  'player',
  'my',
  'your',
  'you',
  'can',
  'should',
  'about',
  'more',
  'less',
  'not',
  'is',
  'do',
  'we',
  'it',
  'of',
  'to',
  'in',
  'on',
  'a',
  'an',
  'or',
  'be',
  'so',
  'when',
  'than',
  'they',
  'them',
  'make',
  'get',
]);

/** Lower case, split, drop filler, fold synonyms and a light English stem. */
export function knowledgeTerms(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOP.has(raw)) continue;
    const word = SYNONYMS[raw] ?? stem(raw);
    out.push(SYNONYMS[word] ?? word);
  }
  return out;
}

function stem(word: string): string {
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

interface Doc {
  entry: KnowledgeEntry;
  index: number;
  tf: Map<string, number>;
  length: number;
}

/** Title and tags count more than body text. */
const FIELD_WEIGHTS = { title: 3, tags: 2, body: 1, actions: 1, signals: 1 } as const;

function buildIndex(entries: readonly KnowledgeEntry[]) {
  const docs: Doc[] = entries.map((entry, index) => {
    const tf = new Map<string, number>();
    let length = 0;
    const add = (text: string, weight: number) => {
      for (const term of knowledgeTerms(text)) {
        tf.set(term, (tf.get(term) ?? 0) + weight);
        length += weight;
      }
    };
    add(entry.title, FIELD_WEIGHTS.title);
    add(
      [entry.id.replace(/-/g, ' '), ...(entry.tags ?? []), ...(entry.genres ?? [])].join(' '),
      FIELD_WEIGHTS.tags,
    );
    add(entry.body, FIELD_WEIGHTS.body);
    add((entry.actions ?? []).join(' '), FIELD_WEIGHTS.actions);
    add((entry.signals ?? []).join(' '), FIELD_WEIGHTS.signals);
    return { entry, index, tf, length };
  });
  const df = new Map<string, number>();
  for (const doc of docs) for (const term of doc.tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  const avgLength = docs.reduce((sum, doc) => sum + doc.length, 0) / Math.max(docs.length, 1);
  return { docs, df, avgLength };
}

let index: ReturnType<typeof buildIndex> | undefined;

/**
 * BM25 keyword search over the knowledge base, in memory. With ~300 short entries this is fast
 * and needs no vector database; synonyms cover most of the vocabulary gap.
 */
export function searchKnowledge(search: KnowledgeSearch): KnowledgeHit[] {
  index ??= buildIndex(KNOWLEDGE_ENTRIES);
  const limit = Math.min(Math.max(search.limit ?? 8, 1), 25);
  const terms = [...new Set(knowledgeTerms(search.query ?? ''))];
  const k1 = 1.2;
  const b = 0.75;
  const n = index.docs.length;
  const hits: (KnowledgeHit & { order: number })[] = [];
  for (const doc of index.docs) {
    const { entry } = doc;
    if (search.domain && entry.domain !== search.domain) continue;
    if (search.genre && entry.genres && !entry.genres.includes(search.genre)) continue;
    if (search.metric && !(entry.metrics ?? []).includes(search.metric)) continue;
    let score = 0;
    for (const term of terms) {
      const tf = doc.tf.get(term);
      if (!tf) continue;
      const df = index.df.get(term) ?? 0;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      score += (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * doc.length) / index.avgLength));
    }
    // A genre-specific entry for the asked genre beats a generic one with the same words.
    if (search.genre && entry.genres?.includes(search.genre)) score *= 1.25;
    if (terms.length > 0 && score === 0) continue;
    hits.push({ entry, score: Math.round(score * 100) / 100, order: doc.index });
  }
  return hits
    .sort((x, y) => y.score - x.score || x.order - y.order)
    .slice(0, limit)
    .map(({ entry, score }) => ({ entry, score }));
}
