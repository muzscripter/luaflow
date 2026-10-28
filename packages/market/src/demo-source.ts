import type {
  ChartSnapshot,
  GamePasses,
  PublicGroup,
  RelatedGame,
  MarketSource,
  PublicGameStats,
  PublicVotes,
} from './source.js';

const DAY_MS = 86_400_000;
const GENRES = ['Simulation', 'Obby & Platformer', 'Roleplay & Avatar Sim', 'Action', 'Survival'];
const WORDS = ['Lava', 'Pet', 'Sky', 'Mine', 'Ninja', 'Farm', 'Robot', 'Ocean', 'Candy', 'Tower'];
const KINDS = ['Tycoon', 'Simulator', 'Obby', 'Battles', 'Story', 'Hangout'];
export const DEMO_UNIVERSE_COUNT = 48;
const FIRST_DEMO_ID = 900_000_001;

interface DemoGame {
  universeId: string;
  name: string;
  genre: string;
  base: number;
  /** Fractional change per day; negative games decline. */
  trend: number;
  ageDays: number;
  studio: string;
}

function demoGames(): DemoGame[] {
  return Array.from({ length: DEMO_UNIVERSE_COUNT }, (_, i) => ({
    universeId: String(FIRST_DEMO_ID + i),
    name: `Sample ${WORDS[i % WORDS.length]} ${KINDS[i % KINDS.length]}`,
    genre: GENRES[i % GENRES.length] ?? 'Simulation',
    base: [60, 140, 900, 2_400, 12_000, 40][i % 6] ?? 100,
    trend: [0.04, -0.02, 0.015, 0.0, 0.06, -0.01, 0.025][i % 7] ?? 0,
    ageDays: [400, 12, 90, 900, 20, 200][i % 6] ?? 100,
    studio: `Sample Studio ${String.fromCharCode(65 + (i % 8))}`,
  }));
}

/**
 * Local development only: fictional experiences with smooth trends so Market can be laid out
 * without polling Roblox. Every name starts with "Sample" and responses are flagged isDemo.
 * Refused in production.
 */
export class DemoMarketSource implements MarketSource {
  readonly isDemo = true;
  calls = 0;
  private readonly byId = new Map(demoGames().map((g) => [g.universeId, g]));

  constructor(
    nodeEnv: string,
    private readonly clock: () => Date = () => new Date(),
  ) {
    if (nodeEnv === 'production') {
      throw new Error('The demo market source is not allowed in production.');
    }
  }

  /** Players at a moment: trend over days, a daily wave, no randomness so tests are stable. */
  playingAt(universeId: string, at: Date): number {
    const g = this.byId.get(universeId);
    if (!g) return 0;
    const days = (at.getTime() - this.clock().getTime()) / DAY_MS;
    const wave = 1 + 0.25 * Math.sin((at.getUTCHours() / 24) * 2 * Math.PI);
    return Math.max(0, Math.round(g.base * Math.exp(g.trend * days) * wave));
  }

  history(universeId: string, days: number): { at: Date; playing: number }[] {
    const now = this.clock().getTime();
    const step = 3 * 3_600_000;
    const out: { at: Date; playing: number }[] = [];
    for (let t = now - days * DAY_MS; t < now; t += step) {
      const at = new Date(t);
      out.push({ at, playing: this.playingAt(universeId, at) });
    }
    return out;
  }

  games(universeIds: readonly string[]): Promise<Map<string, PublicGameStats>> {
    this.calls += 1;
    const now = this.clock();
    const out = new Map<string, PublicGameStats>();
    for (const id of universeIds) {
      const g = this.byId.get(id);
      if (!g) continue;
      out.set(id, {
        universeId: id,
        rootPlaceId: id,
        name: g.name,
        creatorName: g.studio,
        creatorType: 'Group',
        creatorId: String(1000 + (Number(id) % 8)),
        genre: g.genre,
        subgenre: null,
        maxPlayers: 20,
        playing: this.playingAt(id, now),
        visits: g.base * 4_000 * Math.ceil(g.ageDays / 10),
        favorites: g.base * 300,
        createdAt: new Date(now.getTime() - g.ageDays * DAY_MS),
        updatedAt: new Date(now.getTime() - ((Number(id) % 9) + 1) * DAY_MS),
        description:
          Number(id) % 3 === 0
            ? `A sample game. Community: discord.gg/sample${id.slice(-2)}`
            : null,
      });
    }
    return Promise.resolve(out);
  }

  votes(universeIds: readonly string[]): Promise<Map<string, PublicVotes>> {
    this.calls += 1;
    return Promise.resolve(
      new Map(
        universeIds
          .filter((id) => this.byId.has(id))
          .map((id) => [id, { upVotes: 900 + (Number(id) % 7) * 20, downVotes: 100 }]),
      ),
    );
  }

  icons(): Promise<Map<string, string>> {
    this.calls += 1;
    return Promise.resolve(new Map<string, string>());
  }

  thumbnails(): Promise<Map<string, string>> {
    this.calls += 1;
    return Promise.resolve(new Map<string, string>());
  }

  related(universeId: string): Promise<RelatedGame[]> {
    this.calls += 1;
    const g = this.byId.get(universeId);
    return Promise.resolve(
      [...this.byId.values()]
        .filter((o) => g && o.genre === g.genre && o.universeId !== universeId)
        .slice(0, 6)
        .map((o) => ({ universeId: o.universeId, rootPlaceId: o.universeId, name: o.name })),
    );
  }

  creatorGames(): Promise<RelatedGame[]> {
    this.calls += 1;
    return Promise.resolve([]);
  }

  search(query: string): Promise<RelatedGame[]> {
    this.calls += 1;
    const q = query.trim().toLowerCase();
    return Promise.resolve(
      [...this.byId.values()]
        .filter((g) => q && g.name.toLowerCase().includes(q))
        .slice(0, 40)
        .map((g) => ({ universeId: g.universeId, rootPlaceId: g.universeId, name: g.name })),
    );
  }

  passes(universeId: string): Promise<GamePasses | null> {
    this.calls += 1;
    const n = Number(universeId) % 5;
    const prices = Array.from({ length: n }, (_, i) => [25, 99, 199, 499, 1299][i] ?? 99);
    return Promise.resolve(this.byId.has(universeId) ? { prices, count: prices.length } : null);
  }

  group(groupId: string): Promise<PublicGroup | null> {
    this.calls += 1;
    return Promise.resolve({
      memberCount: (Number(groupId) % 8) * 12_000 + 800,
      description: `Sample group. Follow us at x.com/samplestudio${groupId.slice(-1)}`,
    });
  }

  chart(sortId: string): Promise<ChartSnapshot | null> {
    this.calls += 1;
    const now = this.clock();
    const games = [...this.byId.values()];
    const order =
      sortId === 'up-and-coming'
        ? games.sort((a, b) => b.trend - a.trend)
        : games.sort(
            (a, b) => this.playingAt(b.universeId, now) - this.playingAt(a.universeId, now),
          );
    return Promise.resolve({
      sortId,
      filters: 'device=computer,country=all',
      entries: order.slice(0, 30).map((g) => ({
        universeId: g.universeId,
        rootPlaceId: g.universeId,
        name: g.name,
        playerCount: this.playingAt(g.universeId, now),
        upVotes: 900,
        downVotes: 100,
        isSponsored: false,
        genre: g.genre,
      })),
    });
  }

  universeOfPlace(placeId: string): Promise<string | null> {
    return Promise.resolve(this.byId.has(placeId) ? placeId : null);
  }
}
