import type { GamesPort, LiveGame } from './games-port.js';

const CACHE_MS = 60_000;

/**
 * Public player counts and pictures for a workspace's linked experiences. Cached per universe for
 * a minute so a busy dashboard does not hammer Roblox; failures are not cached and yield nulls.
 */
export class LiveStatsService {
  private readonly cache = new Map<string, { at: number; game: LiveGame }>();

  constructor(
    private readonly games: GamesPort,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  get isDemo(): boolean {
    return this.games.isDemo;
  }

  async lookup(universeIds: readonly string[]): Promise<Map<string, LiveGame>> {
    const now = this.clock().getTime();
    const result = new Map<string, LiveGame>();
    const missing: string[] = [];
    for (const id of new Set(universeIds)) {
      const hit = this.cache.get(id);
      if (hit && now - hit.at < CACHE_MS) result.set(id, hit.game);
      else missing.push(id);
    }
    if (missing.length > 0) {
      // Roblox takes up to 50 universes per call; workspaces are far smaller than that.
      const fetched = await this.games.fetch(missing.slice(0, 50)).catch(() => new Map());
      for (const [id, game] of fetched as Map<string, LiveGame>) {
        this.cache.set(id, { at: now, game });
        result.set(id, game);
      }
    }
    return result;
  }
}
