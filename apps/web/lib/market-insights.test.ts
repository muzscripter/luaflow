import type { MarketCardDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { compareInsights } from './market-insights';

const NOW = Date.parse('2026-10-28T00:00:00Z');

function card(over: Partial<MarketCardDto>): MarketCardDto {
  return {
    universeId: '1',
    rootPlaceId: '1',
    name: 'Game',
    url: 'https://www.roblox.com/games/1',
    creatorName: null,
    creatorType: null,
    genre: null,
    iconUrl: null,
    playing: null,
    visits: null,
    favorites: null,
    likeRatio: null,
    avg7: null,
    prior7: null,
    change7: null,
    avg28: null,
    change28: null,
    volatility: null,
    createdAt: null,
    updatedAt: null,
    sampledAt: null,
    chartRank: null,
    updateDriven: false,
    basis: null,
    tags: [],
    creatorId: null,
    subgenre: null,
    thumbnailUrl: null,
    maxPlayers: null,
    upVotes: null,
    downVotes: null,
    avg1: null,
    change1: null,
    avg30: null,
    change30: null,
    visitsGain1: null,
    visitsGain7: null,
    visitsGain30: null,
    peakPlaying: null,
    peakAt: null,
    firstSeenAt: '2026-10-01T00:00:00Z',
    firstPlaying: null,
    opportunity: null,
    momentum: null,
    foundEarly: false,
    why: null,
    ...over,
  };
}

describe('compareInsights', () => {
  it('compares size, growth, likes and favorites with the bigger game as reference', () => {
    const big = card({
      universeId: '1',
      name: 'Big',
      avg7: 12_000,
      change7: 0.05,
      likeRatio: 0.92,
      visits: 1_000_000,
      favorites: 10_000,
      playing: 11_000,
      peakPlaying: 14_000,
    });
    const small = card({
      universeId: '2',
      name: 'Small',
      avg7: 3_000,
      change7: 0.4,
      likeRatio: 0.8,
      visits: 100_000,
      favorites: 3_000,
      updatedAt: '2026-10-25T00:00:00Z',
    });
    const out = compareInsights([small, big], NOW);
    expect(out.differences).toEqual([
      'Big has 4.0× the players of Small (12K vs 3K on average).',
      'Small is growing faster this week: +40% against +5%.',
      'Big is better liked: 92% against 80%.',
      'Small turns more visits into favorites (30.0 vs 10.0 per 1,000 visits).',
    ]);
    expect(out.recommendations[0]).toBe(
      'Small is catching up and was updated 3 days ago: read its update notes and play what changed.',
    );
    expect(out.recommendations.at(-1)).toMatch(/^Play both back to back/);
  });

  it('says nothing it lacks numbers for', () => {
    const out = compareInsights([card({ name: 'A' }), card({ universeId: '2', name: 'B' })], NOW);
    expect(out.differences).toEqual([]);
    expect(out.recommendations).toHaveLength(1);
    expect(compareInsights([card({})], NOW)).toEqual({ differences: [], recommendations: [] });
  });
});
