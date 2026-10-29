import type { DatabaseClient } from '@luaflow/db';
import { describe, expect, it, vi } from 'vitest';
import { MarketService } from './market.service.js';

const mockDb = (candidates: unknown[] = []) => {
  const universe = {
    count: vi.fn().mockResolvedValue(0),
    findFirst: vi.fn().mockResolvedValue(null),
    findMany: vi.fn((query: { where: { OR?: unknown } }) =>
      Promise.resolve(query.where.OR ? candidates : []),
    ),
  };
  const db = {
    marketUniverse: universe,
    marketDaily: { findMany: vi.fn().mockResolvedValue([]) },
    marketTrendBrief: { findMany: vi.fn().mockResolvedValue([]) },
  } as unknown as DatabaseClient;
  return { db, universe };
};

it('reads real observations only and keeps missing history empty even with a demo source', async () => {
  const now = new Date('2026-10-28T12:00:00Z');
  const { db, universe } = mockDb();
  const service = new MarketService(db, { isDemo: true } as never, { clock: () => now });
  expect(await service.trendInsights()).toEqual({
    observedAt: null,
    tracked: 0,
    freshGames: 0,
    top: [],
    rising: [],
    risingBasis: '24h',
    weeklyInDays: 14,
    genres: [],
    themes: [],
    brief: null,
    history: [],
  });
  for (const fn of Object.values(universe)) {
    for (const [query] of fn.mock.calls)
      expect((query as { where: unknown }).where).toMatchObject({ isDemo: false, hiddenAt: null });
  }
  expect(universe.findMany.mock.calls[0]?.[0].where).toMatchObject({
    sampledAt: { gt: new Date('2026-10-28T11:00:00Z') },
  });
});

describe('genre comparisons', () => {
  it('computes weighted change from summed observed averages, leaving mega games out', async () => {
    const now = new Date('2026-10-28T12:00:00Z');
    const game = (genre: string, avg7: number, prior7: number) => ({
      universeId: `${genre}${avg7}`,
      genre,
      avg1: null,
      prior1: null,
      avg7,
      prior7,
      coverage7: 1,
      opportunity: null,
      robloxCreatedAt: null,
      robloxUpdatedAt: null,
      tags: [],
    });
    const { db } = mockDb([
      game('Adventure', 100, 50),
      game('Adventure', 200, 150),
      game('Adventure', 50_000, 10_000),
    ]);
    const result = await new MarketService(db, null, { clock: () => now }).trendInsights();
    expect(result.genres).toEqual([
      { genre: 'Adventure', games: 2, avg7: 300, change7: 0.5, basis: '7d' },
    ]);
  });
});
