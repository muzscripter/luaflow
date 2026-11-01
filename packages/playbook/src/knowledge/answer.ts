import { PLAYBOOK_ETHICS } from '../topics.js';
import { knowledgeRef } from './index.js';
import { searchKnowledge, type KnowledgeSearch } from './search.js';
import { sourceUrl } from './sources.js';
import { KNOWLEDGE_DOMAINS, KNOWLEDGE_NOTE } from './types.js';

/**
 * What `search_knowledge` returns, shared by the MCP tool and the Studio plugin route so both
 * give the AI the same entries, notes and source links. Without any filter it lists the
 * chapters instead of guessing.
 */
export function knowledgeAnswer(search: KnowledgeSearch) {
  const { query, domain, genre, metric, limit } = search;
  const filtered = Boolean(query || domain || genre || metric);
  const hits = filtered ? searchKnowledge({ query, domain, genre, metric, limit: limit ?? 6 }) : [];
  return {
    noMatch: filtered && hits.length === 0,
    note: KNOWLEDGE_NOTE,
    ethics: PLAYBOOK_ETHICS,
    domains: hits.length ? undefined : KNOWLEDGE_DOMAINS,
    entries: hits.map(({ entry }) => ({
      ref: knowledgeRef(entry.id),
      domain: entry.domain,
      title: entry.title,
      body: entry.body,
      actions: entry.actions ?? [],
      checkInData: entry.signals ?? [],
      genres: entry.genres ?? null,
      moves: entry.metrics ?? [],
      sources: entry.sources.map(sourceUrl),
      verifyFirst: entry.verify ?? null,
    })),
  };
}
