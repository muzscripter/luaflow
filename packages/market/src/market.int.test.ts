import { MarketFinderQuerySchema } from '@luaflow/contracts';
import { createPrismaClient } from '@luaflow/db';
import { afterAll, describe, expect, it } from 'vitest';
import { MarketCollector } from './collector.js';
import { MarketDiscoveryService } from './discovery.service.js';
import { MarketService } from './market.service.js';
import {
  MarketRateLimited,
  type ChartSnapshot,
  type GamePasses,
  type MarketSource,
  type PublicGameStats,
  type PublicGroup,
  type PublicVotes,
  type RelatedGame,
} from './source.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required for integration tests');
const db = createPrismaClient({ databaseUrl });
const DAY = 86_400_000;
const NOW = new Date();

afterAll(async () => {
  await db.$disconnect();
});

// Unique ids per run: integration tests never truncate.
const base = 7_000_000_000 + Math.floor(Math.random() * 1_000_000_000);
const RISING = String(base);
const FLAT = String(base + 1);
const FALLING = String(base + 2);
const SPONSORED = String(base + 3);
/** Tracked two days ago: no comparable week yet, so it ranks on its last 24 hours. */
const NEW = String(base + 4);

/** Players per game a given number of days ago. */
const curve: Record<string, (daysAgo: number) => number> = {
  [RISING]: (d) => (d < 7 ? 300 : 120),
  [FLAT]: () => 500,
  [FALLING]: (d) => (d < 7 ? 150 : 400),
  [SPONSORED]: () => 50,
  [NEW]: (d) => (d < 1 ? 900 : 300),
};

class FakeSource implements MarketSource {
  readonly isDemo = false;
  calls = 0;
  gone = new Set<string>();
  limitNext = false;

  private tick() {
    this.calls += 1;
    if (this.limitNext) throw new MarketRateLimited(1000);
  }

  thumbnails(): Promise<Map<string, string>> {
    this.tick();
    return Promise.resolve(new Map<string, string>());
  }

  related(): Promise<RelatedGame[]> {
    this.tick();
    return Promise.resolve([]);
  }

  creatorGames(): Promise<RelatedGame[]> {
    this.tick();
    return Promise.resolve([]);
  }

  search(): Promise<RelatedGame[]> {
    this.tick();
    return Promise.resolve([{ universeId: FLAT, rootPlaceId: FLAT, name: 'Game' }]);
  }

  passes(): Promise<GamePasses | null> {
    this.tick();
    return Promise.resolve({ prices: [50, 400, 100], count: 3 });
  }

  group(): Promise<PublicGroup | null> {
    this.tick();
    return Promise.resolve({ memberCount: 1234, description: 'Socials: discord.gg/growth' });
  }

  history(universeId: string, days: number) {
    const out: { at: Date; playing: number }[] = [];
    const from = NOW.getTime() - (universeId === NEW ? 2 : days) * DAY;
    for (let t = from; t < NOW.getTime() - 3_600_000; t += 3 * 3_600_000) {
      out.push({ at: new Date(t), playing: curve[universeId]?.((NOW.getTime() - t) / DAY) ?? 0 });
    }
    return out;
  }

  games(ids: readonly string[]): Promise<Map<string, PublicGameStats>> {
    this.tick();
    const out = new Map<string, PublicGameStats>();
    for (const id of ids) {
      if (!curve[id] || this.gone.has(id)) continue;
      out.set(id, {
        universeId: id,
        rootPlaceId: id,
        name: `Game ${id}`,
        creatorName: id === FLAT ? 'Steady Studio' : 'Growth Studio',
        creatorType: 'Group',
        creatorId: id === FLAT ? '501' : '502',
        genre: 'Simulation',
        subgenre: null,
        maxPlayers: 30,
        playing: curve[id](0),
        visits: 1_000_000,
        favorites: 5_000,
        createdAt: new Date(NOW.getTime() - 300 * DAY),
        updatedAt: new Date(NOW.getTime() - 2 * DAY),
        description: 'Follow x.com/growthstudio',
      });
    }
    return Promise.resolve(out);
  }

  votes(ids: readonly string[]): Promise<Map<string, PublicVotes>> {
    this.tick();
    return Promise.resolve(new Map(ids.map((id) => [id, { upVotes: 90, downVotes: 10 }])));
  }

  icons(): Promise<Map<string, string>> {
    this.tick();
    return Promise.resolve(new Map<string, string>());
  }

  chart(sortId: string): Promise<ChartSnapshot | null> {
    this.tick();
    if (sortId !== 'top-trending') return Promise.resolve(null);
    const entry = (id: string, isSponsored: boolean) => ({
      universeId: id,
      rootPlaceId: id,
      name: `Game ${id}`,
      playerCount: curve[id]?.(0) ?? 0,
      upVotes: 1,
      downVotes: 0,
      isSponsored,
      genre: 'Simulation',
    });
    return Promise.resolve({
      sortId,
      filters: 'device=computer,country=all',
      entries: [
        entry(SPONSORED, true),
        entry(RISING, false),
        entry(FLAT, false),
        entry(FALLING, false),
        entry(NEW, false),
      ],
    });
  }

  universeOfPlace(placeId: string): Promise<string | null> {
    return Promise.resolve(curve[placeId] ? placeId : null);
  }
}

describe('market collector and lists', () => {
  const source = new FakeSource();
  const collector = new MarketCollector(db, source, {
    clock: () => NOW,
    maxCalls: 1000,
    chartEveryMs: 0,
  });
  const market = new MarketService(db, source, { clock: () => NOW });

  it('tracks charted games, samples them and scores growth', async () => {
    const result = await collector.run();
    expect(result.charts).toBe(1);
    expect(result.rateLimited).toBe(false);
    const rising = await db.marketUniverse.findUniqueOrThrow({ where: { universeId: RISING } });
    expect(rising.avg7).toBeGreaterThan(250);
    expect(rising.prior7).toBeCloseTo(120, 0);
    expect(rising.coverage7).toBeGreaterThanOrEqual(0.7);
    expect(rising.tier).toBe('HOT');
    expect(rising.upVotes).toBe(90);
  });

  it('ranks rising games by growth and leaves out falling ones', async () => {
    const list = await market.list({ list: 'rising', limit: 100 });
    const ids = list.games.map((g) => g.universeId);
    expect(ids).toContain(RISING);
    expect(ids).not.toContain(FALLING);
    expect(ids).not.toContain(FLAT);
    const game = list.games.find((g) => g.universeId === RISING);
    expect(game?.change7).toBeGreaterThan(1);
    expect(game?.url).toBe(`https://www.roblox.com/games/${RISING}`);
    expect(list.collecting).toBe(true);
  });

  it('ranks a game without a comparable week on its last day, and keeps steady games out of Trending', async () => {
    const discovery = new MarketDiscoveryService(db, source, { clock: () => NOW });
    const query = MarketFinderQuerySchema.parse({ sort: 'trending', window: '7d', pageSize: '60' });
    const finder = await discovery.finder(query);
    const fresh = finder.games.find((g) => g.universeId === NEW);
    expect(fresh?.change7).toBeNull();
    expect(fresh?.change1).toBeGreaterThan(1);
    expect(fresh?.why).toMatch(/24 hours/);
    expect(fresh?.momentum).toBe('emerging');
    expect(fresh?.opportunity).toBeGreaterThan(0);
    const ids = finder.games.map((g) => g.universeId);
    // Week-over-week growth outranks a day's growth at half weight; both beat a flat game.
    expect(ids.indexOf(RISING)).toBeLessThan(ids.indexOf(NEW));
    expect(ids.indexOf(NEW)).toBeLessThan(ids.indexOf(FLAT));
    const discover = await discovery.discover({ window: '7d' });
    const trending = discover.sections.find((s) => s.key === 'trending');
    const shown = trending?.games.map((g) => g.universeId) ?? [];
    expect(shown).toContain(RISING);
    expect(shown).toContain(NEW);
    expect(shown).not.toContain(FLAT);
    expect(discover.cadence.tickMinutes).toBe(5);
  });

  it('shows chart lists without sponsored placements, renumbered', async () => {
    const list = await market.list({ list: 'chart-trending', limit: 10 });
    expect(list.games.map((g) => g.universeId)).toEqual([RISING, FLAT, FALLING, NEW]);
    expect(list.games.map((g) => g.chartRank)).toEqual([1, 2, 3, 4]);
    expect(list.chartFilters).toBe('device=computer,country=all');
  });

  it('groups studios and returns daily history', async () => {
    const studios = await market.list({ list: 'studios', limit: 100 });
    expect(studios.studios.map((s) => s.name)).toEqual(
      expect.arrayContaining(['Growth Studio', 'Steady Studio']),
    );
    const detail = await market.game(RISING);
    expect(detail.daily.length).toBeGreaterThanOrEqual(28);
    expect(detail.charts[0]?.rank).toBe(2);
  });

  it('hides games Roblox stops returning', async () => {
    source.gone.add(FALLING);
    await db.marketUniverse.update({ where: { universeId: FALLING }, data: { nextSampleAt: NOW } });
    const result = await collector.run();
    expect(result.hidden).toBeGreaterThanOrEqual(1);
    await expect(market.game(FALLING)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('reads passes, group facts and social links into the game profile', async () => {
    const rising = await db.marketUniverse.findUniqueOrThrow({ where: { universeId: RISING } });
    expect(rising.passCount).toBe(3);
    expect(rising.passMedianPrice).toBe(100);
    expect(rising.groupMembers).toBe(1234);
    const intel = await new MarketDiscoveryService(db, source, { clock: () => NOW }).intel(RISING);
    expect(intel.profile.links).toEqual([
      { kind: 'x', url: 'https://x.com/growthstudio', from: 'game' },
      { kind: 'discord', url: 'https://discord.gg/growth', from: 'group' },
    ]);
    expect(intel.profile.communityUrl).toBe('https://www.roblox.com/communities/502');
    expect(intel.profile.passes).toEqual({
      count: 3,
      minPrice: 50,
      medianPrice: 100,
      maxPrice: 400,
    });
  });

  it('stops the run when Roblox rate limits', async () => {
    source.limitNext = true;
    const result = await collector.run();
    expect(result.rateLimited).toBe(true);
    source.limitNext = false;
  });

  it('adds a game from a pasted link', async () => {
    await expect(market.track(`https://www.roblox.com/games/${FLAT}/Some-Game`)).resolves.toEqual({
      universeId: FLAT,
    });
    await expect(market.track('not a link')).rejects.toMatchObject({ code: 'validation_failed' });
  });
});
