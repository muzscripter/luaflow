import type { ShowcaseResponse } from '@luaflow/contracts';
import { DEMO_ENTRIES, type GamesPort } from './games-port.js';
import { SHOWCASE_GAMES, SHOWCASE_STUDIOS, type ShowcaseEntry } from './entries.js';

const CACHE_MS = 60_000;

/**
 * Builds the homepage showcase: the configured games with live numbers from Roblox. When Roblox
 * cannot be reached, games are still listed but their numbers are null, never estimated.
 */
export class ShowcaseService {
  private cached: { at: number; value: ShowcaseResponse } | null = null;
  private readonly entries: readonly ShowcaseEntry[];
  private readonly studios: readonly string[];

  constructor(
    private readonly games: GamesPort,
    options: {
      entries?: readonly ShowcaseEntry[];
      studios?: readonly string[];
      now?: () => Date;
    } = {},
  ) {
    const configured = options.entries ?? SHOWCASE_GAMES;
    this.entries = configured.length === 0 && games.isDemo ? DEMO_ENTRIES : configured;
    this.studios = options.studios ?? SHOWCASE_STUDIOS;
    this.now = options.now ?? (() => new Date());
  }

  private readonly now: () => Date;

  async get(): Promise<ShowcaseResponse> {
    const now = this.now();
    if (this.cached && now.getTime() - this.cached.at < CACHE_MS) {
      return this.cached.value;
    }
    let live: Awaited<ReturnType<GamesPort['fetch']>> | null = null;
    try {
      live = await this.games.fetch(this.entries.map((e) => e.universeId));
    } catch {
      live = null;
    }
    const games = this.entries.map((entry) => {
      const game = live?.get(entry.universeId);
      return {
        universeId: entry.universeId,
        name: entry.name ?? game?.name ?? 'Roblox experience',
        studio: entry.studio,
        url: game
          ? `https://www.roblox.com/games/${game.rootPlaceId}`
          : `https://www.roblox.com/games/start?universeId=${entry.universeId}`,
        iconUrl: game?.iconUrl ?? null,
        thumbnailUrl: game?.thumbnailUrl ?? null,
        media: game?.media ?? [],
        playing: game ? game.playing : null,
        visits: game ? game.visits : null,
      };
    });
    const sum = (key: 'playing' | 'visits') =>
      games.length > 0 && games.every((g) => g[key] !== null)
        ? games.reduce((total, g) => total + (g[key] ?? 0), 0)
        : null;
    const studios = [...new Set([...this.studios, ...this.entries.map((e) => e.studio)])];
    const value: ShowcaseResponse = {
      games: [...games].sort((a, b) => (b.playing ?? -1) - (a.playing ?? -1)),
      studios,
      totals: { playing: sum('playing'), visits: sum('visits') },
      isDemo: this.games.isDemo,
      updatedAt: now.toISOString(),
    };
    // Only cache complete answers, so a Roblox hiccup is retried on the next request.
    if (live !== null) {
      this.cached = { at: now.getTime(), value };
    }
    return value;
  }
}
