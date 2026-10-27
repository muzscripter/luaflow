import { z } from 'zod';

/** Public counts for one experience, as Roblox returned them. Untrusted data. */
export interface PublicGameStats {
  universeId: string;
  rootPlaceId: string;
  name: string;
  creatorName: string | null;
  creatorType: 'User' | 'Group' | null;
  genre: string | null;
  playing: number;
  visits: number;
  favorites: number;
  createdAt: Date | null;
  updatedAt: Date | null;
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

/** Where Market reads public Roblox data. Every method may throw MarketRateLimited. */
export interface MarketSource {
  readonly isDemo: boolean;
  /** Counts for up to 50 experiences; experiences Roblox did not return are absent. */
  games(universeIds: readonly string[]): Promise<Map<string, PublicGameStats>>;
  votes(universeIds: readonly string[]): Promise<Map<string, PublicVotes>>;
  icons(universeIds: readonly string[]): Promise<Map<string, string>>;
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
      genre_l1: z.string().nullish().catch(null),
      genre: z.string().nullish().catch(null),
      created: date,
      updated: date,
      creator: z
        .object({ name: z.string().nullish(), type: z.string().nullish() })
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

const UniverseOfPlace = z.object({ universeId: z.number().int().positive().nullable() });

function genreOf(value: string | null | undefined): string | null {
  const g = value ? clean(value.trim(), 60) : '';
  return g && g !== 'All' ? g : null;
}

/**
 * Roblox's public game endpoints (games.roblox.com, thumbnails.roblox.com) and the explore-api
 * behind roblox.com/charts. None needs a cookie. explore-api is undocumented and the games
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
    },
  ) {}

  async games(universeIds: readonly string[]): Promise<Map<string, PublicGameStats>> {
    const ids = valid(universeIds);
    const out = new Map<string, PublicGameStats>();
    if (ids.length === 0) return out;
    const body = await this.get(
      `https://games.roblox.com/v1/games?universeIds=${ids.join(',')}`,
      GamesResponse,
    );
    for (const g of body.data) {
      const type = g.creator?.type;
      out.set(g.id, {
        universeId: g.id,
        rootPlaceId: g.rootPlaceId,
        name: clean(g.name, 200),
        creatorName: g.creator?.name ? clean(g.creator.name, 100) : null,
        creatorType: type === 'User' || type === 'Group' ? type : null,
        genre: genreOf(g.genre_l1 ?? g.genre),
        playing: g.playing,
        visits: g.visits,
        favorites: g.favoritedCount,
        createdAt: g.created,
        updatedAt: g.updated,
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
        'user-agent': `ShipLuaMarket/0.1 (+${this.options.contactUrl ?? 'https://shiplua.com'})`,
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

function valid(ids: readonly string[]): string[] {
  return ids.filter((v) => /^[1-9]\d{0,18}$/.test(v)).slice(0, MAX_BATCH);
}
