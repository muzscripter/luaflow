import { describe, expect, it } from 'vitest';
import { DemoGames, RobloxPublicGames, type GamesPort, type LiveGame } from './games-port.js';
import { ShowcaseService } from './showcase.js';

const entries = [
  { universeId: '100', studio: 'Boss Studios' },
  { universeId: '200', studio: 'Northwind', name: 'Pet Tycoon' },
];

function port(result: Map<string, LiveGame> | Error): GamesPort & { calls: number } {
  return {
    isDemo: false,
    calls: 0,
    fetch() {
      this.calls += 1;
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    },
  };
}

const live = (id: string, playing: number): LiveGame => ({
  universeId: id,
  name: `Game ${id}`,
  rootPlaceId: `9${id}`,
  playing,
  visits: playing * 1000,
  favorites: null,
  likeRatio: null,
  iconUrl: null,
  thumbnailUrl: null,
  media: [],
});

describe('ShowcaseService', () => {
  it('adds live numbers, sorts by players and sums totals', async () => {
    const games = port(
      new Map([
        ['100', live('100', 50)],
        ['200', live('200', 900)],
      ]),
    );
    const result = await new ShowcaseService(games, { entries, studios: ['Extra'] }).get();
    expect(result.games.map((g) => g.name)).toEqual(['Pet Tycoon', 'Game 100']);
    expect(result.games[0]?.url).toBe('https://www.roblox.com/games/9200');
    expect(result.totals).toEqual({ playing: 950, visits: 950_000 });
    expect(result.studios).toEqual(['Extra', 'Boss Studios', 'Northwind']);
    expect(result.isDemo).toBe(false);
  });

  it('never estimates: unreachable Roblox gives null numbers and is not cached', async () => {
    const games = port(new Error('offline'));
    const service = new ShowcaseService(games, { entries });
    const result = await service.get();
    expect(result.games.every((g) => g.playing === null && g.visits === null)).toBe(true);
    expect(result.totals).toEqual({ playing: null, visits: null });
    await service.get();
    expect(games.calls).toBe(2);
  });

  it('caches a complete answer for a minute', async () => {
    let now = new Date('2026-10-26T12:00:00Z');
    const games = port(new Map([['100', live('100', 1)]]));
    const service = new ShowcaseService(games, { entries: entries.slice(0, 1), now: () => now });
    await service.get();
    now = new Date('2026-10-26T12:00:30Z');
    await service.get();
    expect(games.calls).toBe(1);
    now = new Date('2026-10-26T12:01:01Z');
    await service.get();
    expect(games.calls).toBe(2);
  });

  it('shows nothing until real entries are configured', async () => {
    const result = await new ShowcaseService(port(new Map()), { entries: [], studios: [] }).get();
    expect(result.games).toEqual([]);
    expect(result.totals).toEqual({ playing: null, visits: null });
  });
});

describe('DemoGames', () => {
  it('is refused in production and flagged as demo', async () => {
    expect(() => new DemoGames('production')).toThrow();
    const result = await new ShowcaseService(new DemoGames('development'), { entries: [] }).get();
    expect(result.isDemo).toBe(true);
    expect(result.games.length).toBeGreaterThan(0);
  });
});

describe('RobloxPublicGames', () => {
  it('parses responses and drops icon URLs from other hosts', async () => {
    const http: typeof fetch = (url) => {
      const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      const body = href.includes('/votes')
        ? { data: [{ id: 1, upVotes: 90, downVotes: 10 }] }
        : href.includes('multiget')
          ? {
              data: [
                {
                  universeId: 1,
                  thumbnails: [
                    {
                      state: 'Completed',
                      imageUrl: 'https://tr.rbxcdn.com/wide/768/432/Image/Png',
                    },
                  ],
                },
                { universeId: 2, thumbnails: [{ state: 'Pending', imageUrl: null }] },
              ],
            }
          : href.includes('thumbnails')
            ? {
                data: [
                  {
                    targetId: 1,
                    state: 'Completed',
                    imageUrl: 'https://tr.rbxcdn.com/abc/256/256/Image/Png',
                  },
                  { targetId: 2, state: 'Completed', imageUrl: 'https://evil.example/x.png' },
                ],
              }
            : {
                data: [
                  {
                    id: 1,
                    rootPlaceId: 11,
                    name: 'One',
                    playing: 5,
                    visits: 10,
                    favoritedCount: 3,
                  },
                  { id: 2, rootPlaceId: 22, name: 'Two', playing: 7, visits: 20 },
                ],
              };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    };
    const result = await new RobloxPublicGames(http).fetch(['1', '2', 'bad id']);
    expect(result.get('1')?.iconUrl).toBe('https://tr.rbxcdn.com/abc/256/256/Image/Png');
    expect(result.get('2')?.iconUrl).toBeNull();
    expect(result.get('1')?.thumbnailUrl).toBe('https://tr.rbxcdn.com/wide/768/432/Image/Png');
    expect(result.get('2')?.thumbnailUrl).toBeNull();
    expect(result.get('1')?.media).toEqual(['https://tr.rbxcdn.com/wide/768/432/Image/Png']);
    expect(result.get('2')?.media).toEqual([]);
    expect(result.get('2')?.playing).toBe(7);
    expect(result.get('1')?.favorites).toBe(3);
    expect(result.get('2')?.favorites).toBeNull();
    expect(result.get('1')?.likeRatio).toBeCloseTo(0.9);
    expect(result.get('2')?.likeRatio).toBeNull();
  });

  it('fails on a non-OK response', async () => {
    const http = () => Promise.resolve(new Response('no', { status: 503 }));
    await expect(new RobloxPublicGames(http as typeof fetch).fetch(['1'])).rejects.toThrow();
  });
});
