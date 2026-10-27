import type { InsightMetricId } from '@luaflow/contracts';
import { PLAYBOOK_ENTRIES, type PlaybookEntry } from './entries.js';
import type { PlaybookTopicId } from './topics.js';

export interface PlaybookSearch {
  topic?: PlaybookTopicId | undefined;
  metric?: InsightMetricId | undefined;
  /** Free words, matched against titles, summaries and actions. */
  query?: string | undefined;
  limit?: number | undefined;
}

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);

/** Entries matching a topic, a metric they move, and words, best match first. */
export function searchPlaybook(search: PlaybookSearch): PlaybookEntry[] {
  const limit = Math.min(Math.max(search.limit ?? 8, 1), 20);
  const terms = search.query ? words(search.query) : [];
  const scored = PLAYBOOK_ENTRIES.filter(
    (entry) =>
      (!search.topic || entry.topic === search.topic) &&
      (!search.metric || entry.levers.includes(search.metric)),
  ).map((entry, index) => {
    if (terms.length === 0) return { entry, score: 0, index };
    const title = words(entry.title);
    const body = words([entry.summary, ...entry.actions, ...(entry.avoid ?? [])].join(' '));
    let score = 0;
    for (const term of terms) {
      if (title.some((w) => w.startsWith(term))) score += 3;
      if (body.some((w) => w.startsWith(term))) score += 1;
      if (entry.id.includes(term)) score += 2;
    }
    return { entry, score, index };
  });
  return scored
    .filter((row) => terms.length === 0 || row.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((row) => row.entry);
}
