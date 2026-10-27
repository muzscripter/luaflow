import { z } from 'zod';

export interface LiveGame {
  universeId: string;
  name: string;
  rootPlaceId: string;
  playing: number;
  visits: number;
  /** Players who favourited the game; null when Roblox did not say. */
  favorites: number | null;
  /** Share of thumbs-up votes, 0..1; null when Roblox did not say or nobody voted. */
  likeRatio: number | null;
  iconUrl: string | null;
  /** Wide 16:9 game picture, when Roblox has one. */
  thumbnailUrl: string | null;
  /** Every wide picture Roblox has for the game, in its order, up to MAX_MEDIA. */
  media: string[];
}

const MAX_MEDIA = 10;

/** Reads public numbers for a set of experiences. */
export interface GamesPort {
  readonly isDemo: boolean;
  fetch(universeIds: readonly string[]): Promise<Map<string, LiveGame>>;
}

const GamesResponse = z.object({
  data: z.array(
    z.object({
      id: z.number().int(),
      rootPlaceId: z.number().int(),
      name: z.string().max(200),
      playing: z.number().int().nonnegative().catch(0),
      visits: z.number().int().nonnegative().catch(0),
      favoritedCount: z.number().int().nonnegative().nullable().optional().catch(null),
    }),
  ),
});

const VotesResponse = z.object({
  data: z.array(
    z.object({
      id: z.number().int(),
      upVotes: z.number().int().nonnegative(),
      downVotes: z.number().int().nonnegative(),
    }),
  ),
});

const IconsResponse = z.object({
  data: z.array(
    z.object({
      targetId: z.number().int(),
      state: z.string(),
      imageUrl: z.string().nullable().optional(),
    }),
  ),
});

const ThumbnailsResponse = z.object({
  data: z.array(
    z.object({
      universeId: z.number().int(),
      thumbnails: z
        .array(
          z.object({
            state: z.string(),
            imageUrl: z.string().nullable().optional(),
          }),
        )
        .catch([]),
    }),
  ),
});

const ICON_HOST = /^https:\/\/[a-z0-9-]+\.rbxcdn\.com\//;

/**
 * Roblox's public, unauthenticated game endpoints (games.roblox.com/v1/games and
 * games/votes, thumbnails.roblox.com/v1/games/icons and multiget/thumbnails). Not in doc 06, so unverified: responses are parsed
 * strictly, treated as untrusted data, and any failure yields no numbers instead of guesses.
 */
export class RobloxPublicGames implements GamesPort {
  readonly isDemo = false;

  constructor(
    private readonly http: typeof fetch = fetch,
    private readonly timeoutMs = 5000,
  ) {}

  async fetch(universeIds: readonly string[]): Promise<Map<string, LiveGame>> {
    const result = new Map<string, LiveGame>();
    const ids = universeIds.filter((id) => /^\d{1,20}$/.test(id));
    if (ids.length === 0) {
      return result;
    }
    const query = ids.join(',');
    const [games, votes, icons, thumbnails] = await Promise.all([
      this.get(`https://games.roblox.com/v1/games?universeIds=${query}`, GamesResponse),
      this.get(`https://games.roblox.com/v1/games/votes?universeIds=${query}`, VotesResponse).catch(
        () => ({ data: [] }),
      ),
      this.get(
        `https://thumbnails.roblox.com/v1/games/icons?universeIds=${query}&size=256x256&format=Png&isCircular=false`,
        IconsResponse,
      ).catch(() => ({ data: [] })),
      this.get(
        `https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${query}&countPerUniverse=${MAX_MEDIA}&defaults=true&size=768x432&format=Png&isCircular=false`,
        ThumbnailsResponse,
      ).catch(() => ({ data: [] })),
    ]);
    const iconFor = new Map(
      icons.data
        .filter((i) => i.state === 'Completed' && i.imageUrl && ICON_HOST.test(i.imageUrl))
        .map((i) => [String(i.targetId), i.imageUrl ?? null]),
    );
    const likesFor = new Map(
      votes.data
        .filter((v) => v.upVotes + v.downVotes > 0)
        .map((v) => [String(v.id), v.upVotes / (v.upVotes + v.downVotes)]),
    );
    const mediaFor = new Map<string, string[]>();
    for (const entry of thumbnails.data) {
      const urls = entry.thumbnails
        .filter((t) => t.state === 'Completed' && t.imageUrl && ICON_HOST.test(t.imageUrl))
        .map((t) => t.imageUrl ?? '')
        .slice(0, MAX_MEDIA);
      if (urls.length > 0) mediaFor.set(String(entry.universeId), urls);
    }
    for (const game of games.data) {
      const id = String(game.id);
      result.set(id, {
        universeId: id,
        name: game.name,
        rootPlaceId: String(game.rootPlaceId),
        playing: game.playing,
        visits: game.visits,
        favorites: game.favoritedCount ?? null,
        likeRatio: likesFor.get(id) ?? null,
        iconUrl: iconFor.get(id) ?? null,
        thumbnailUrl: mediaFor.get(id)?.[0] ?? null,
        media: mediaFor.get(id) ?? [],
      });
    }
    return result;
  }

  private async get<T>(url: string, schema: z.ZodType<T>): Promise<T> {
    const response = await this.http(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`Roblox responded ${response.status}`);
    }
    return schema.parse(await response.json());
  }
}

/**
 * Local development only: fixed, clearly fictional sample numbers so the homepage can be laid out
 * without network access. Responses are flagged isDemo and the UI badges them. Refused in production.
 */
export class DemoGames implements GamesPort {
  readonly isDemo = true;

  constructor(nodeEnv: string) {
    if (nodeEnv === 'production') {
      throw new Error('The demo showcase is not allowed in production.');
    }
  }

  fetch(universeIds: readonly string[]): Promise<Map<string, LiveGame>> {
    const result = new Map<string, LiveGame>();
    universeIds.forEach((id, index) => {
      result.set(id, {
        universeId: id,
        name: `Sample experience ${index + 1}`,
        rootPlaceId: id,
        playing: 1200 * (index + 1) + 37 * index * index,
        visits: 3_400_000 * (index + 1),
        favorites: 41_000 * (index + 1),
        likeRatio: 0.9 - index * 0.01,
        iconUrl: null,
        thumbnailUrl: null,
        media: [],
      });
    });
    return Promise.resolve(result);
  }
}

/** Universe IDs used with DemoGames when no real entries are configured. */
export const DEMO_ENTRIES = 'ABCDEFGH'
  .split('')
  .map((letter, index) => ({ universeId: String(index + 1), studio: `Sample Studio ${letter}` }));

const UniverseOfPlaceResponse = z.object({ universeId: z.number().int().positive().nullable() });

/**
 * Looks up the game behind a place, and a game's name and icon, for experience auto-setup. Uses
 * Roblox's public endpoints (apis.roblox.com/universes/v1/places/{id}/universe and the ones above);
 * answers are parsed strictly and any failure yields null, never a guess.
 */
export class RobloxGameLookup {
  private readonly games: RobloxPublicGames;

  constructor(
    private readonly http: typeof fetch = fetch,
    private readonly timeoutMs = 5000,
  ) {
    this.games = new RobloxPublicGames(http, timeoutMs);
  }

  async universeOfPlace(placeId: string): Promise<string | null> {
    if (!/^\d{1,20}$/.test(placeId)) return null;
    try {
      const response = await this.http(
        `https://apis.roblox.com/universes/v1/places/${placeId}/universe`,
        { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(this.timeoutMs) },
      );
      if (!response.ok) return null;
      const { universeId } = UniverseOfPlaceResponse.parse(await response.json());
      return universeId === null ? null : String(universeId);
    } catch {
      return null;
    }
  }

  async game(
    universeId: string,
  ): Promise<{ universeId: string; name: string; iconUrl: string | null } | null> {
    try {
      const game = (await this.games.fetch([universeId])).get(universeId);
      return game ? { universeId, name: game.name, iconUrl: game.iconUrl } : null;
    } catch {
      return null;
    }
  }
}
