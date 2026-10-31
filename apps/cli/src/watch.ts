import type { Remote } from './remote.js';
import type { Watching } from './tui.js';

/**
 * What the status bar says shipLua watches: the studio this sign-in belongs to, its games, and
 * how many people play them right now (Roblox's public games endpoint, the same one the
 * homepage showcase uses). Anything that fails just leaves that part out.
 */

const TIMEOUT_MS = 4_000;

export async function watching(
  remote: Pick<Remote, 'callTool'>,
  fetcher: typeof fetch = fetch,
): Promise<Watching | null> {
  let universes: string[];
  try {
    const studio = await remote.callTool('get_studio', {});
    const games = Array.isArray(studio.experiences) ? studio.experiences : [];
    universes = games
      .map((game: unknown) => {
        const id = (game as { robloxUniverseId?: unknown } | null)?.robloxUniverseId;
        return typeof id === 'string' || typeof id === 'number' ? String(id) : '';
      })
      .filter((id) => /^\d{1,20}$/.test(id));
    const result: Watching = { studios: 1, games: games.length, playing: null };
    if (universes.length === 0) return result;
    result.playing = await playing(universes, fetcher);
    return result;
  } catch {
    return null;
  }
}

async function playing(universes: string[], fetcher: typeof fetch): Promise<number | null> {
  try {
    const response = await fetcher(
      `https://games.roblox.com/v1/games?universeIds=${universes.slice(0, 50).join(',')}`,
      { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: { playing?: unknown }[] };
    let total = 0;
    for (const game of body.data ?? []) {
      if (typeof game.playing === 'number' && Number.isFinite(game.playing)) total += game.playing;
    }
    return total;
  } catch {
    return null;
  }
}
