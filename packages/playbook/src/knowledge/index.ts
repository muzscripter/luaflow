import { KNOWLEDGE_ENTRIES } from './entries/index.js';
import type { KnowledgeEntry } from './types.js';

export { KNOWLEDGE_ENTRIES } from './entries/index.js';
export {
  searchKnowledge,
  knowledgeTerms,
  type KnowledgeHit,
  type KnowledgeSearch,
} from './search.js';
export { robloxDocsRawUrl, sourceUrl } from './sources.js';
export { ROBLOX_DOCS_SNAPSHOT, ROBLOX_DOCS_SNAPSHOT_AT } from './roblox-docs-snapshot.js';
export {
  KNOWLEDGE_CHECKED_AT,
  KNOWLEDGE_DOMAIN_IDS,
  KNOWLEDGE_DOMAINS,
  KNOWLEDGE_GENRES,
  KNOWLEDGE_NOTE,
  type KnowledgeDomainId,
  type KnowledgeEntry,
  type KnowledgeGenre,
  type KnowledgeSource,
} from './types.js';

const BY_ID = new Map(KNOWLEDGE_ENTRIES.map((entry) => [entry.id, entry]));

export function knowledgeEntry(id: string): KnowledgeEntry | undefined {
  return BY_ID.get(id);
}

/** How answers cite an entry. */
export function knowledgeRef(id: string): string {
  return `knowledge:${id}`;
}
