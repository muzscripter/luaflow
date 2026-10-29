import type { DatabaseClient } from '@luaflow/db';
import { describe, expect, it, vi } from 'vitest';
import { MarketService } from './market.service.js';

it('reads real observations only and keeps missing history empty even with a demo source', async () => {
  const now = new Date('2026-10-28T12:00:00Z');
  const universe = {
    count: vi.fn().mockResolvedValue(0),
    findFirst: vi.fn().mockResolvedValue(null),
    findMany: vi.fn().mockResolvedValue([]),
    groupBy: vi.fn().mockResolvedValue([]),
  };
  const db = { marketUniverse: universe } as unknown as DatabaseClient;
  const service = new MarketService(db, { isDemo: true } as never, { clock: () => now });
  expect(await service.trendInsights()).toEqual({
    observedAt: null,
    tracked: 0,
    freshGames: 0,
    top: [],
    rising: [],
    genres: [],
  });
  for (const fn of Object.values(universe)) {
    for (const [query] of fn.mock.calls)
      expect(query.where).toMatchObject({ isDemo: false, hiddenAt: null });
  }
  expect(universe.findMany.mock.calls[0]?.[0].where.sampledAt.gt).toEqual(
    new Date('2026-10-28T11:00:00Z'),
  );
  expect(universe.groupBy.mock.calls[0]?.[0].where).toMatchObject({
    coverage7: { gte: 0.7 },
    prior7: { gt: 0 },
  });
});

describe('genre comparisons', () => {
  it('computes weighted change from summed observed averages, without averaging percentages', async () => {
    const universe = {
      count: vi.fn().mockResolvedValue(2),
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      groupBy: vi
        .fn()
        .mockResolvedValue([
          { genre: 'Adventure', _sum: { avg7: 300, prior7: 200 }, _count: { _all: 2 } },
        ]),
    };
    const result = await new MarketService(
      { marketUniverse: universe } as unknown as DatabaseClient,
      null,
    ).trendInsights();
    expect(result.genres).toEqual([{ genre: 'Adventure', games: 2, avg7: 300, change7: 0.5 }]);
  });
});
