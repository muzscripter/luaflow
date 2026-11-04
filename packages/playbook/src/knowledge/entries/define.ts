import type { KnowledgeDomainId, KnowledgeEntry } from '../types.js';

export type KnowledgeDraft = Omit<KnowledgeEntry, 'domain'>;

/** Stamps a chapter's domain on its entries, so each file lists only content. */
export const define = (
  domain: KnowledgeDomainId,
  drafts: readonly KnowledgeDraft[],
): KnowledgeEntry[] => drafts.map((draft) => ({ ...draft, domain }));
