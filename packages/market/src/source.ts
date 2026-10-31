import { z } from 'zod';

/** Public counts for one experience, as Roblox returned them. Untrusted data. */
export interface PublicGameStats {
  universeId: string;
  rootPlaceId: string;
  name: string;
  creatorName: string | null;
  creatorType: 'User' | 'Group' | null;
  creatorId: string | null;
  genre: string | null;
  subgenre: string | null;
  maxPlayers: number | null;
  playing: number;
  visits: number;
  favorites: number;
  createdAt: Date | null;
  updatedAt: Date | null;
  /** The public description: social links, and stored clipped for theme tags; never shown. */
  description: string | null;
}

/** Prices in Robux of a game's passes that are for sale. */
export interface GamePasses {
  prices: number[];
  count: number;
}

/** A Roblox group's public page facts. */
export interface PublicGroup {
  memberCount: number;
  description: string | null;
}

export interface PublicVotes {
  upVotes: number;
  downVotes: number;
}

export interface ChartEntry {
  universeId: string;
  rootPlaceId: string;
  name: string;
  playerCount: number;
  upVotes: number;
  downVotes: number;
  isSponsored: boolean;
  genre: string | null;
}

export interface ChartSnapshot {
  sortId: string;
  /** The filters Roblox says it applied, e.g. "device=computer,age=all,country=all". */
  filters: string;
  entries: ChartEntry[];
}

/** A game Roblox lists as related to another, or as made by one creator. */
export interface RelatedGame {
  universeId: string;
  rootPlaceId: string;
  name: string;
}

/** Where Market reads public Roblox data. Every method may throw MarketRateLimited. */
export interface MarketSource {
  readonly isDemo: boolean;
  /** Counts for up to 50 experiences; experiences Roblox did not return are absent. */
  games(universeIds: readonly string[]): Promise<Map<string, PublicGameStats>>;
  votes(universeIds: readonly string[]): Promise<Map<string, PublicVotes>>;
  icons(universeIds: readonly string[]): Promise<Map<string, string>>;
  /** Wide 768x432 thumbnails, first image per game. */
  thumbnails(universeIds: readonly string[]): Promise<Map<string, string>>;
  /** Roblox's related-games list for one experience. */
  related(universeId: string): Promise<RelatedGame[]>;
  /** Public games of one user or group, newest first. */
  creatorGames(type: 'User' | 'Group', creatorId: string): Promise<RelatedGame[]>;
  /** Roblox's own game search (the roblox.com search box), sponsored results left out. */
  search(query: string): Promise<RelatedGame[]>;
  /** Game passes listed for one experience (public, no cookie). */
  passes(universeId: string): Promise<GamePasses | null>;
  /** A group's member count and description (public, no cookie). */
  group(groupId: string): Promise<PublicGroup | null>;
  chart(sortId: string): Promise<ChartSnapshot | null>;
  universeOfPlace(placeId: string): Promise<string | null>;
  /** Demo only: made-up past readings so a fresh dev database has trends to show. */
  history?(universeId: string, days: number): { at: Date; playing: number }[];
  /** Calls made so far, so a run can keep to its budget. */
  readonly calls: number;
}

export class MarketRateLimited extends Error {
  constructor(readonly retryAfterMs: number) {
    super('Roblox asked us to slow down');
  }
}

const MAX_BATCH = 50;
const ICON_HOST = /^https:\/\/[a-z0-9-]+\.rbxcdn\.com\//;
// Strip control characters and cap length: names are other creators' text.
const clean = (value: string, max: number) =>
  // eslint-disable-next-line no-control-regex
  value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max);
const id = z.number().int().positive().transform(String);
const count = z.number().int().nonnegative().catch(0);
const date = z
  .string()
  .nullish()
  .transform((v) => {
    const d = v ? new Date(v) : null;
    return d && !Number.isNaN(d.getTime()) ? d : null;
  });

const GamesResponse = z.object({
  data: z.array(
    z.object({
      id,
      rootPlaceId: id,
      name: z.string(),
      playing: count,
      visits: count,
      favoritedCount: count,
      description: z.string().nullish().catch(null),
      genre_l1: z.string().nullish().catch(null),
      genre: z.string().nullish().catch(null),
      genre_l2: z.string().nullish().catch(null),
      maxPlayers: z.number().int().positive().nullish().catch(null),
      created: date,
      updated: date,
      creator: z
        .object({
          id: z.number().int().positive().nullish().catch(null),
          name: z.string().nullish(),
          type: z.string().nullish(),
        })
        .nullish()
        .catch(null),
    }),
  ),
});

const VotesResponse = z.object({
  data: z.array(z.object({ id, upVotes: count, downVotes: count })),
});

const IconsResponse = z.object({
  data: z.array(z.object({ targetId: id, state: z.string(), imageUrl: z.string().nullish() })),
});

const ThumbnailsResponse = z.object({
  data: z.array(
    z.object({
      universeId: id,
      thumbnails: z
        .array(z.object({ state: z.string(), imageUrl: z.string().nullish() }))
        .catch([]),
    }),
  ),
});

const RecommendationsResponse = z.object({
  games: z
    .array(
      z.object({
        universeId: id,
        placeId: id,
        name: z.string(),
        isSponsored: z.boolean().catch(false),
      }),
    )
    .catch([]),
});

const CreatorGamesResponse = z.object({
  data: z
    .array(z.object({ id, name: z.string(), rootPlace: z.object({ id }).nullish().catch(null) }))
    .catch([]),
});

const SortContentResponse = z.object({
  sortId: z.string().max(64),
  appliedFilters: z.string().max(120).catch(''),
  games: z
    .array(
      z.object({
        universeId: id,
        rootPlaceId: id,
        name: z.string(),
        playerCount: count,
        totalUpVotes: count,
        totalDownVotes: count,
        isSponsored: z.boolean().catch(false),
        genreL1: z.string().nullish().catch(null),
      }),
    )
    .catch([]),
});

const OmniSearchResponse = z.object({
  searchResults: z
    .array(
      z.object({
        contentGroupType: z.string().nullish().catch(null),
        contents: z
          .array(
            z.object({
              universeId: id,
              rootPlaceId: id,
              name: z.string(),
              isSponsored: z.boolean().catch(false),
              contentType: z.string().nullish().catch(null),
            }),
          )
          .catch([]),
      }),
    )
    .catch([]),
});

const GamePassesResponse = z.object({
  gamePasses: z
    .array(
      z.object({
        isForSale: z.boolean().catch(false),
        price: z.number().int().nonnegative().nullish().catch(null),
      }),
    )
    .catch([]),
});

const GroupResponse = z.object({
  memberCount: count,
  description: z.string().nullish().catch(null),
});

const UniverseOfPlace = z.object({ universeId: z.number().int().positive().nullable() });

function genreOf(value: string | null | undefined): string | null {
  const g = value ? clean(value.trim(), 60) : '';
  return g && g !== 'All' ? g : null;
}

/**
 * Roblox's public game endpoints (games.roblox.com, thumbnails.roblox.com), the explore-api
 * behind roblox.com/charts and the search-api behind its search box. None needs a cookie. explore-api is undocumented and the games
 * endpoints are legacy with no published limits (MARKET_DATA_SOURCES.md), so calls are spaced,
 * 429s stop the run, and responses are parsed strictly.
 */
export class RobloxMarketSource implements MarketSource {
  readonly isDemo = false;
  calls = 0;
  private lastCallAt = 0;

  constructor(
    private readonly options: {
      http?: typeof fetch;
      /** Minimum time between two calls. */
      spacingMs?: number;
      timeoutMs?: number;
      sessionId: string;
      contactUrl?: string;
      logger?: { warn(details: object, message: string): void };
    },
  ) {}

  async games(universeIds: readonly string[]): Promise<Map<string, PublicGameStats>> {
    const ids = valid(universeIds);
    const out = new Map<string, PublicGameStats>();
    if (ids.length === 0) return out;
    const body = await this.get(
      `https://games.roblox.com/v1/games?universeIds=${ids.join(',')}`,
      z.object({ data: z.array(z.unknown()) }),
    );
    const data = body.data.filter(
      (g) =>
        !(
          typeof g === 'object' &&
          g !== null &&
          (('id' in g && g.id === 0) || ('rootPlaceId' in g && g.rootPlaceId === 0))
        ),
    );
    const skippedCount = body.data.length - data.length;
    if (skippedCount > 0) {
      this.options.logger?.warn({ skippedCount }, 'Skipped Roblox games with zero IDs');
    }
    for (const g of GamesResponse.parse({ data }).data) {
      const type = g.creator?.type;
      out.set(g.id, {
        universeId: g.id,
        rootPlaceId: g.rootPlaceId,
        name: clean(g.name, 200),
        creatorName: g.creator?.name ? clean(g.creator.name, 100) : null,
        creatorType: type === 'User' || type === 'Group' ? type : null,
        creatorId: g.creator?.id ? String(g.creator.id) : null,
        genre: genreOf(g.genre_l1 ?? g.genre),
        subgenre: subgenreOf(g.genre_l2),
        maxPlayers: g.maxPlayers ?? null,
        playing: g.playing,
        visits: g.visits,
        favorites: g.favoritedCount,
        createdAt: g.created,
        updatedAt: g.updated,
        description: g.description ? clean(g.description, 4000) : null,
      });
    }
    return out;
  }

  async votes(universeIds: readonly string[]): Promise<Map<string, PublicVotes>> {
    const ids = valid(universeIds);
    if (ids.length === 0) return new Map();
    const body = await this.get(
      `https://games.roblox.com/v1/games/votes?universeIds=${ids.join(',')}`,
      VotesResponse,
    );
    return new Map(body.data.map((v) => [v.id, { upVotes: v.upVotes, downVotes: v.downVotes }]));
  }

  async icons(universeIds: readonly string[]): Promise<Map<string, string>> {
    const ids = valid(universeIds);
    if (ids.length === 0) return new Map();
    const body = await this.get(
      `https://thumbnails.roblox.com/v1/games/icons?universeIds=${ids.join(',')}&size=150x150&format=Png&isCircular=false`,
      IconsResponse,
    );
    return new Map(
      body.data
        .filter((i) => i.state === 'Completed' && i.imageUrl && ICON_HOST.test(i.imageUrl))
        .map((i) => [i.targetId, i.imageUrl ?? '']),
    );
  }

  async thumbnails(universeIds: readonly string[]): Promise<Map<string, string>> {
    const ids = valid(universeIds);
    if (ids.length === 0) return new Map();
    const body = await this.get(
      `https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${ids.join(',')}&countPerUniverse=1&defaults=true&size=768x432&format=Png&isCircular=false`,
      ThumbnailsResponse,
    );
    const out = new Map<string, string>();
    for (const t of body.data) {
      const first = t.thumbnails[0];
      if (first?.state === 'Completed' && first.imageUrl && ICON_HOST.test(first.imageUrl)) {
        out.set(t.universeId, first.imageUrl);
      }
    }
    return out;
  }

  async related(universeId: string): Promise<RelatedGame[]> {
    if (valid([universeId]).length === 0) return [];
    const body = await this.get(
      `https://games.roblox.com/v1/games/recommendations/game/${universeId}?maxRows=24`,
      RecommendationsResponse,
    );
    return body.games
      .filter((g) => !g.isSponsored && g.universeId !== universeId)
      .map((g) => ({ universeId: g.universeId, rootPlaceId: g.placeId, name: clean(g.name, 200) }));
  }

  async creatorGames(type: 'User' | 'Group', creatorId: string): Promise<RelatedGame[]> {
    if (valid([creatorId]).length === 0) return [];
    const path = type === 'Group' ? 'groups' : 'users';
    const body = await this.get(
      `https://games.roblox.com/v2/${path}/${creatorId}/games?accessFilter=Public&limit=50&sortOrder=Desc`,
      CreatorGamesResponse,
    );
    return body.data.flatMap((g) =>
      g.rootPlace
        ? [{ universeId: g.id, rootPlaceId: g.rootPlace.id, name: clean(g.name, 200) }]
        : [],
    );
  }

  async search(query: string): Promise<RelatedGame[]> {
    const q = clean(query.trim(), 80);
    if (!q) return [];
    const body = await this.get(
      `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(q)}&sessionId=${this.options.sessionId}&pageType=all`,
      OmniSearchResponse,
    );
    const seen = new Set<string>();
    return body.searchResults
      .flatMap((r) => r.contents)
      .filter((c) => !c.isSponsored && (c.contentType ?? 'Game') === 'Game')
      .filter((c) => !seen.has(c.universeId) && seen.add(c.universeId))
      .slice(0, 40)
      .map((c) => ({
        universeId: c.universeId,
        rootPlaceId: c.rootPlaceId,
        name: clean(c.name, 200),
      }));
  }

  async passes(universeId: string): Promise<GamePasses | null> {
    if (valid([universeId]).length === 0) return null;
    const body = await this.get(
      `https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes?passView=Full&pageSize=100`,
      GamePassesResponse,
    );
    const prices = body.gamePasses.flatMap((p) =>
      p.isForSale && p.price !== null && p.price !== undefined ? [p.price] : [],
    );
    return { prices, count: prices.length };
  }

  async group(groupId: string): Promise<PublicGroup | null> {
    if (valid([groupId]).length === 0) return null;
    const body = await this.get(`https://groups.roblox.com/v1/groups/${groupId}`, GroupResponse);
    return {
      memberCount: body.memberCount,
      description: body.description ? clean(body.description, 4000) : null,
    };
  }

  async chart(sortId: string): Promise<ChartSnapshot | null> {
    if (!/^[a-z0-9-]{1,64}$/.test(sortId)) return null;
    const body = await this.get(
      `https://apis.roblox.com/explore-api/v1/get-sort-content?sessionId=${this.options.sessionId}&sortId=${sortId}&device=computer&country=all`,
      SortContentResponse,
    );
    return {
      sortId,
      filters: body.appliedFilters || 'device=computer,country=all',
      entries: body.games.map((g) => ({
        universeId: g.universeId,
        rootPlaceId: g.rootPlaceId,
        name: clean(g.name, 200),
        playerCount: g.playerCount,
        upVotes: g.totalUpVotes,
        downVotes: g.totalDownVotes,
        isSponsored: g.isSponsored,
        genre: genreOf(g.genreL1),
      })),
    };
  }

  async universeOfPlace(placeId: string): Promise<string | null> {
    if (!/^[1-9]\d{0,19}$/.test(placeId)) return null;
    const body = await this.get(
      `https://apis.roblox.com/universes/v1/places/${placeId}/universe`,
      UniverseOfPlace,
    ).catch((error: unknown) => {
      if (error instanceof MarketRateLimited) throw error;
      return { universeId: null };
    });
    return body.universeId === null ? null : String(body.universeId);
  }

  private async get<T>(url: string, schema: z.ZodType<T>): Promise<T> {
    const spacing = this.options.spacingMs ?? 1000;
    const wait = this.lastCallAt + spacing - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    this.lastCallAt = Date.now();
    this.calls += 1;
    const http = this.options.http ?? fetch;
    const response = await http(url, {
      headers: {
        accept: 'application/json',
        'user-agent': `shipLuaMarket/0.1 (+${this.options.contactUrl ?? 'https://shiplua.com'})`,
      },
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 8000),
    });
    if (response.status === 429) {
      const seconds = Number(response.headers.get('retry-after'));
      throw new MarketRateLimited(
        Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60_000,
      );
    }
    if (!response.ok) throw new Error(`Roblox responded ${response.status}`);
    return schema.parse(await response.json());
  }
}

/** "RPG > Action RPG" or "Action RPG" → "Action RPG". */
function subgenreOf(value: string | null | undefined): string | null {
  const last = value?.split('>').pop()?.trim();
  return last ? genreOf(last) : null;
}

function valid(ids: readonly string[]): string[] {
  return ids.filter((v) => /^[1-9]\d{0,18}$/.test(v)).slice(0, MAX_BATCH);
}
