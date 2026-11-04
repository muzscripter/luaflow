import type { MarketOpportunitiesResponse, MarketOpportunityCardDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { limitOpportunities } from './opportunity-limit.js';

function card(i: number): MarketOpportunityCardDto {
  return {
    game: {
      universeId: String(1000 + i),
      rootPlaceId: String(2000 + i),
      name: `Game ${i}`,
      description: null,
      creatorName: null,
      creatorType: null,
      creatorId: null,
      genre: 'Adventure',
      subgenre: null,
      iconUrl: null,
      thumbnailUrl: null,
      playing: 10,
      visits: 100,
      likes: 1,
      dislikes: 0,
      maxPlayers: null,
      upVotes: null,
      downVotes: null,
      avg1: null,
      change1: null,
      avg7: null,
      change7: null,
      avg30: null,
      change30: null,
      visitsGain1: null,
      visitsGain7: null,
      visitsGain30: null,
      peakPlaying: null,
      peakAt: null,
      firstSeenAt: '2026-01-01T00:00:00.000Z',
      firstPlaying: null,
      opportunity: 50,
      momentum: null,
      foundEarly: false,
      updatedAt: '2026-01-01T00:00:00.000Z',
      createdAt: null,
    },
    parts: [],
    confidence: 0.5,
    reasons: [{ tone: 'up', text: 'secret reason' }],
    daily: [{ day: '2026-01-01', avg: 10, peak: 12 }],
    daysToPeak: 3,
  } as unknown as MarketOpportunityCardDto;
}

const page = (pageNo: number, cards: number, total: number): MarketOpportunitiesResponse => ({
  cards: Array.from({ length: cards }, (_, i) => card(i)),
  total,
  page: pageNo,
  pageSize: 12,
  observedAt: null,
  cadence: { tickMinutes: 5, hotMinutes: 10, coldMinutes: 180 },
  counts: {
    all: total,
    'found-early': 0,
    emerging: 0,
    accelerating: 0,
    breakout: 0,
    declining: 0,
  },
  isDemo: false,
  collecting: true,
});

describe('limitOpportunities', () => {
  it('shows everything when the plan has no limit or few results exist', () => {
    expect(limitOpportunities(page(1, 12, 40), null)).toMatchObject({ locked: null });
    expect(limitOpportunities(page(1, 2, 2), 3).cards).toHaveLength(2);
  });

  it('keeps only the top results and redacts locked teasers', () => {
    const first = limitOpportunities(page(1, 12, 40), 3);
    expect(first.cards).toHaveLength(3);
    expect(first.locked?.visible).toBe(3);
    expect(first.locked?.hidden).toBe(37);
    expect(first.locked?.previews.length).toBeGreaterThan(0);
    for (const preview of first.locked?.previews ?? []) {
      expect(preview.locked).toBe(true);
      expect(preview).not.toHaveProperty('reasons');
      expect(preview).not.toHaveProperty('daily');
      expect(preview).not.toHaveProperty('opportunity');
    }
    expect(limitOpportunities(page(2, 12, 40), 3).cards).toHaveLength(0);
    expect(limitOpportunities(page(2, 12, 40), 15).cards).toHaveLength(3);
  });
});
