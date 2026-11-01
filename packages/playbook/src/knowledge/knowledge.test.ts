import { InsightMetricIdSchema } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import {
  KNOWLEDGE_DOMAIN_IDS,
  KNOWLEDGE_ENTRIES,
  KNOWLEDGE_GENRES,
  ROBLOX_DOCS_SNAPSHOT,
  knowledgeEntry,
  knowledgeRef,
  searchKnowledge,
  sourceUrl,
} from './index.js';

describe('knowledge entries', () => {
  it('has a broad, unique set of entries', () => {
    expect(KNOWLEDGE_ENTRIES.length).toBeGreaterThanOrEqual(200);
    const ids = KNOWLEDGE_ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it('covers every domain and genre', () => {
    for (const domain of KNOWLEDGE_DOMAIN_IDS) {
      expect(
        KNOWLEDGE_ENTRIES.some((entry) => entry.domain === domain),
        domain,
      ).toBe(true);
    }
    for (const genre of KNOWLEDGE_GENRES) {
      expect(
        KNOWLEDGE_ENTRIES.some((entry) => entry.genres?.includes(genre)),
        genre,
      ).toBe(true);
    }
  });

  it('keeps every entry well formed and sourced', () => {
    for (const entry of KNOWLEDGE_ENTRIES) {
      expect(entry.title.length, entry.id).toBeGreaterThan(5);
      expect(entry.body.length, entry.id).toBeGreaterThan(80);
      expect(entry.body.length, entry.id).toBeLessThan(900);
      expect(entry.sources.length, entry.id).toBeGreaterThan(0);
      for (const metric of entry.metrics ?? []) {
        expect(InsightMetricIdSchema.safeParse(metric).success, `${entry.id}: ${metric}`).toBe(
          true,
        );
      }
      for (const genre of entry.genres ?? []) expect(KNOWLEDGE_GENRES).toContain(genre);
      for (const source of entry.sources)
        expect(sourceUrl(source), entry.id).toMatch(/^https:\/\//);
    }
  });

  it('has a snapshot hash for every Roblox docs page it cites', () => {
    for (const entry of KNOWLEDGE_ENTRIES) {
      for (const source of entry.sources) {
        if (!source.startsWith('rbx:')) continue;
        expect(ROBLOX_DOCS_SNAPSHOT[source.slice(4)], `${entry.id}: ${source}`).toMatch(
          /^[0-9a-f]{64}$/,
        );
      }
    }
  });

  it('looks entries up by id', () => {
    expect(knowledgeEntry('diagnose-player-drop')?.domain).toBe('diagnosis');
    expect(knowledgeEntry('nope')).toBeUndefined();
    expect(knowledgeRef('diagnose-player-drop')).toBe('knowledge:diagnose-player-drop');
  });
});

describe('searchKnowledge', () => {
  it('answers "why did players drop" with diagnosis entries', () => {
    const hits = searchKnowledge({ query: 'why did our players drop this week' });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.slice(0, 3).some((hit) => hit.entry.domain === 'diagnosis')).toBe(true);
  });

  it('finds competitor and audience shift entries', () => {
    const competitor = searchKnowledge({ query: 'a bigger competitor launched' });
    expect(competitor.slice(0, 5).map((hit) => hit.entry.id)).toContain('competitor-launch');
    const audience = searchKnowledge({ query: 'audience shifting to more competitive players' });
    expect(audience.slice(0, 5).map((hit) => hit.entry.id)).toContain('shift-toward-competitive');
  });

  it('folds synonyms like D7 and gacha', () => {
    expect(searchKnowledge({ query: 'D7 low' }).length).toBeGreaterThan(0);
    const odds = searchKnowledge({ query: 'gacha odds' });
    expect(odds.slice(0, 5).map((hit) => hit.entry.id)).toContain('paid-random-odds');
  });

  it('filters by domain, genre and metric', () => {
    for (const hit of searchKnowledge({ domain: 'experiments', limit: 25 })) {
      expect(hit.entry.domain).toBe('experiments');
    }
    const obby = searchKnowledge({ query: 'stages difficulty', genre: 'obby' });
    expect(obby[0]?.entry.id).toBe('genre-obby');
    for (const hit of obby)
      expect(!hit.entry.genres || hit.entry.genres.includes('obby')).toBe(true);
    for (const hit of searchKnowledge({ metric: 'ClientCrashRate15m' })) {
      expect(hit.entry.metrics).toContain('ClientCrashRate15m');
    }
  });

  it('caps the result count', () => {
    expect(searchKnowledge({ query: 'retention' })).toHaveLength(8);
    expect(searchKnowledge({ query: 'retention', limit: 3 })).toHaveLength(3);
    expect(searchKnowledge({ query: 'retention', limit: 999 }).length).toBeLessThanOrEqual(25);
  });
});
