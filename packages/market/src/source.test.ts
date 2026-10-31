import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { RobloxMarketSource } from './source.js';

const game = {
  id: 123,
  rootPlaceId: 456,
  name: 'Example game',
  playing: 10,
  visits: 100,
  favoritedCount: 20,
};

function sourceWith(data: unknown[]) {
  const logger = { warn: vi.fn() };
  const http = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data }));
  const source = new RobloxMarketSource({ sessionId: 'test', spacingMs: 0, http, logger });
  return { source, logger };
}

describe('RobloxMarketSource.games', () => {
  it('skips zero IDs and logs the count while retaining valid games', async () => {
    const { source, logger } = sourceWith([
      { id: 0 },
      game,
      { id: 234, rootPlaceId: 0 },
      { id: 0, rootPlaceId: 0 },
      { ...game, id: 345, rootPlaceId: 678 },
    ]);

    const games = await source.games(['123', '234', '345']);

    expect([...games.keys()]).toEqual(['123', '345']);
    expect(games.get('123')).toMatchObject({
      universeId: '123',
      rootPlaceId: '456',
      name: game.name,
      playing: 10,
      visits: 100,
      favorites: 20,
    });
    expect(games.get('345')?.rootPlaceId).toBe('678');
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      { skippedCount: 3 },
      'Skipped Roblox games with zero IDs',
    );
  });

  it('returns an empty map when every entry has a zero ID', async () => {
    const { source, logger } = sourceWith([{ id: 0 }, { rootPlaceId: 0 }]);

    expect(await source.games(['123'])).toEqual(new Map());
    expect(logger.warn).toHaveBeenCalledWith(
      { skippedCount: 2 },
      'Skipped Roblox games with zero IDs',
    );
  });

  it('does not warn for valid games', async () => {
    const { source, logger } = sourceWith([game]);

    expect((await source.games(['123'])).size).toBe(1);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it.each([
    { ...game, id: -1 },
    { ...game, rootPlaceId: -1 },
    { ...game, id: '0' },
    { ...game, name: null },
    { ...game, rootPlaceId: undefined },
  ])('still rejects other malformed games: %j', async (invalid) => {
    const { source } = sourceWith([game, invalid]);

    await expect(source.games(['123'])).rejects.toBeInstanceOf(z.ZodError);
  });
});
