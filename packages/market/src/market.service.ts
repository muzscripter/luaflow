import {
  AppError,
  MARKET_CHART_SORTS,
  type MarketGameDetailDto,
  type MarketGameDto,
  type MarketGenreDto,
  type MarketQuery,
  type MarketResponse,
  type MarketTrendInsights,
  type MarketStudioDto,
} from '@luaflow/contracts';
import type { DatabaseClient } from '@luaflow/db';
import {
  MIN_COVERAGE,
  RISING_FLOOR,
  growthScore,
  likeRatio,
  percentChange,
  risingBand,
} from './scoring.js';
import { comparePeers } from './peers.js';
import type { MarketSource } from './source.js';

const DAY_MS = 86_400_000;
const CANDIDATES = 5_000;

type Row = Awaited<ReturnType<DatabaseClient['marketUniverse']['findMany']>>[number];

const toCount = (v: bigint | number | null) => (v === null ? null : Number(v));

export type MarketUniverseRow = Row;

export function gameDto(u: Row, now: Date, chartRank: number | null = null): MarketGameDto {
  return {
    universeId: u.universeId,
    rootPlaceId: u.rootPlaceId,
    name: u.name,
    url: `https://www.roblox.com/games/${u.rootPlaceId}`,
    creatorName: u.creatorName,
    creatorType: u.creatorType === 'User' || u.creatorType === 'Group' ? u.creatorType : null,
    genre: u.genre,
    iconUrl: u.iconUrl,
    playing: u.playing,
    visits: toCount(u.visits),
    favorites: toCount(u.favorites),
    likeRatio: likeRatio(u.upVotes, u.downVotes),
    avg7: u.avg7,
    prior7: u.prior7,
    change7: percentChange(u.avg7, u.prior7),
    avg28: u.avg28,
    change28: percentChange(u.avg28, u.prior28),
    volatility: u.volatility,
    createdAt: u.robloxCreatedAt?.toISOString() ?? null,
    updatedAt: u.robloxUpdatedAt?.toISOString() ?? null,
    sampledAt: u.sampledAt?.toISOString() ?? null,
    chartRank,
    updateDriven:
      u.robloxUpdatedAt !== null && now.getTime() - u.robloxUpdatedAt.getTime() < 7 * DAY_MS,
  };
}

/**
 * Reads Market lists. Market is global public data: any signed-in person may read it, and it
 * never mixes in a studio's own analytics.
 */
export class MarketService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly source: MarketSource | null,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  private get isDemo() {
    return this.source?.isDemo ?? false;
  }

  async list(query: MarketQuery): Promise<MarketResponse> {
    const now = this.clock();
    const base = {
      hiddenAt: null,
      isDemo: this.isDemo,
      ...(query.genre ? { genre: query.genre } : {}),
    };
    const tracked = await this.db.marketUniverse.count({
      where: { hiddenAt: null, isDemo: this.isDemo },
    });
    const response: MarketResponse = {
      list: query.list,
      games: [],
      studios: [],
      genres: [],
      tracked,
      chartFilters: null,
      observedAt: null,
      isDemo: this.isDemo,
      collecting: this.source !== null,
    };
    const scored = () =>
      this.db.marketUniverse.findMany({
        where: { ...base, avg7: { not: null } },
        orderBy: { avg7: 'desc' },
        take: CANDIDATES,
      });

    switch (query.list) {
      case 'rising':
      case 'small-rising': {
        const rows = (await scored()).filter((u) => risingBand(u) === query.list);
        rows.sort(
          (a, b) =>
            growthScore(b.avg7 ?? 0, b.prior7 ?? 0) - growthScore(a.avg7 ?? 0, a.prior7 ?? 0),
        );
        response.games = rows.slice(0, query.limit).map((u) => gameDto(u, now));
        response.genres = await this.genres(now);
        break;
      }
      case 'monthly': {
        const rows = (await scored()).filter(
          (u) =>
            u.avg28 !== null &&
            u.prior28 !== null &&
            u.avg28 > u.prior28 &&
            Math.max(u.avg28, u.prior28) >= RISING_FLOOR,
        );
        rows.sort(
          (a, b) =>
            growthScore(b.avg28 ?? 0, b.prior28 ?? 0) - growthScore(a.avg28 ?? 0, a.prior28 ?? 0),
        );
        response.games = rows.slice(0, query.limit).map((u) => gameDto(u, now));
        break;
      }
      case 'playing': {
        const rows = await this.db.marketUniverse.findMany({
          where: {
            ...base,
            playing: { not: null },
            sampledAt: { gt: new Date(now.getTime() - 3_600_000) },
          },
          orderBy: { playing: 'desc' },
          take: query.limit,
        });
        response.games = rows.map((u) => gameDto(u, now));
        break;
      }
      case 'new': {
        const rows = await this.db.marketUniverse.findMany({
          where: {
            ...base,
            robloxCreatedAt: { gt: new Date(now.getTime() - 28 * DAY_MS) },
            playing: { not: null },
          },
          orderBy: [{ avg7: { sort: 'desc', nulls: 'last' } }, { playing: 'desc' }],
          take: query.limit,
        });
        response.games = rows.map((u) => gameDto(u, now));
        break;
      }
      case 'studios':
        response.studios = this.studios(await scored()).slice(0, query.limit);
        break;
      case 'screen': {
        // Signals worth a closer look, never advice: growing month and week, steady, liked, updated.
        const rows = (await scored()).filter((u) => {
          const like = likeRatio(u.upVotes, u.downVotes);
          return (
            u.avg28 !== null &&
            u.prior28 !== null &&
            u.avg28 > u.prior28 &&
            (u.avg7 ?? 0) >= RISING_FLOOR &&
            (u.prior7 === null || (u.avg7 ?? 0) >= u.prior7 * 0.95) &&
            (u.volatility ?? 1) <= 0.5 &&
            (like ?? 0) >= 0.8 &&
            u.robloxUpdatedAt !== null &&
            now.getTime() - u.robloxUpdatedAt.getTime() < 30 * DAY_MS
          );
        });
        rows.sort(
          (a, b) =>
            growthScore(b.avg28 ?? 0, b.prior28 ?? 0) - growthScore(a.avg28 ?? 0, a.prior28 ?? 0),
        );
        response.games = rows.slice(0, query.limit).map((u) => gameDto(u, now));
        break;
      }
      default: {
        const sortId = MARKET_CHART_SORTS[query.list];
        const latest = await this.db.marketChartObservation.findFirst({
          where: { sortId, universe: { isDemo: this.isDemo } },
          orderBy: { observedAt: 'desc' },
          select: { observedAt: true, filters: true },
        });
        if (!latest) break;
        const seen = await this.db.marketChartObservation.findMany({
          where: {
            sortId,
            filters: latest.filters,
            observedAt: latest.observedAt,
            isSponsored: false,
            universe: base,
          },
          orderBy: { rank: 'asc' },
          include: { universe: true },
          take: query.limit,
        });
        // Organic position: sponsored placements are left out and the rest renumbered.
        response.games = seen.map((o, i) => gameDto(o.universe, now, i + 1));
        response.chartFilters = latest.filters;
        response.observedAt = latest.observedAt.toISOString();
      }
    }
    if (!response.observedAt) {
      const last = await this.db.marketUniverse.findFirst({
        where: { isDemo: this.isDemo, sampledAt: { not: null } },
        orderBy: { sampledAt: 'desc' },
        select: { sampledAt: true },
      });
      response.observedAt = last?.sampledAt?.toISOString() ?? null;
    }
    return response;
  }

  private studios(rows: Row[]): MarketStudioDto[] {
    const by = new Map<string, { type: string | null; rows: Row[] }>();
    for (const u of rows) {
      if (!u.creatorName) continue;
      const key = `${u.creatorType ?? ''}:${u.creatorName}`;
      const entry = by.get(key) ?? { type: u.creatorType, rows: [] };
      entry.rows.push(u);
      by.set(key, entry);
    }
    return [...by.values()]
      .map(({ type, rows: games }) => {
        const avg7 = games.reduce((s, g) => s + (g.avg7 ?? 0), 0);
        const comparable = games.filter(
          (g) => g.prior7 !== null && (g.coverage7 ?? 0) >= MIN_COVERAGE,
        );
        const now7 = comparable.reduce((s, g) => s + (g.avg7 ?? 0), 0);
        const prior7 = comparable.reduce((s, g) => s + (g.prior7 ?? 0), 0);
        const top = games[0];
        const studio: MarketStudioDto = {
          name: top?.creatorName ?? '',
          type: type === 'User' || type === 'Group' ? type : null,
          games: games.length,
          avg7,
          change7: percentChange(now7, prior7),
          topGame: top?.name ?? '',
        };
        return studio;
      })
      .sort((a, b) => b.avg7 - a.avg7);
  }

  /** Reads stored observations only. Never calls a discovery source or substitutes demo data. */
  async trendInsights(): Promise<MarketTrendInsights> {
    const now = this.clock();
    const real = { hiddenAt: null, isDemo: false } as const;
    const fresh = { ...real, sampledAt: { gt: new Date(now.getTime() - 3_600_000) } };
    const [tracked, freshGames, latest, top, rising, genres] = await Promise.all([
      this.db.marketUniverse.count({ where: real }),
      this.db.marketUniverse.count({ where: { ...fresh, playing: { not: null } } }),
      this.db.marketUniverse.findFirst({
        where: real,
        orderBy: { sampledAt: { sort: 'desc', nulls: 'last' } },
      }),
      this.db.marketUniverse.findMany({
        where: { ...fresh, playing: { not: null } },
        orderBy: [{ playing: 'desc' }, { universeId: 'asc' }],
        take: 10,
      }),
      this.db.marketUniverse.findMany({
        where: {
          ...real,
          sampledAt: { gt: new Date(now.getTime() - DAY_MS) },
          coverage7: { gte: MIN_COVERAGE },
          avg7: { gte: RISING_FLOOR },
          prior7: { gt: 0 },
        },
        orderBy: { avg7: 'desc' },
        take: CANDIDATES,
      }),
      this.db.marketUniverse.groupBy({
        by: ['genre'],
        where: {
          ...real,
          sampledAt: { gt: new Date(now.getTime() - DAY_MS) },
          genre: { not: null },
          coverage7: { gte: MIN_COVERAGE },
          avg7: { not: null },
          prior7: { gt: 0 },
        },
        _sum: { avg7: true, prior7: true },
        _count: { _all: true },
      }),
    ]);
    return {
      observedAt: latest?.sampledAt?.toISOString() ?? null,
      tracked,
      freshGames,
      top: top.map((u) => gameDto(u, now)),
      rising: rising
        .filter((u) => (u.avg7 ?? 0) > (u.prior7 ?? 0))
        .sort(
          (a, b) =>
            growthScore(b.avg7 ?? 0, b.prior7 ?? 0) - growthScore(a.avg7 ?? 0, a.prior7 ?? 0),
        )
        .slice(0, 5)
        .map((u) => gameDto(u, now)),
      genres: genres
        .map((g) => ({
          genre: g.genre ?? '',
          games: g._count._all,
          avg7: g._sum.avg7 ?? 0,
          change7: percentChange(g._sum.avg7, g._sum.prior7),
        }))
        .sort((a, b) => b.avg7 - a.avg7),
    };
  }

  private async genres(now: Date): Promise<MarketGenreDto[]> {
    void now;
    const rows = await this.db.marketUniverse.groupBy({
      by: ['genre'],
      where: {
        hiddenAt: null,
        isDemo: this.isDemo,
        genre: { not: null },
        coverage7: { gte: MIN_COVERAGE },
        prior7: { not: null },
        OR: [{ avg7: { gte: RISING_FLOOR } }, { prior7: { gte: RISING_FLOOR } }],
      },
      _sum: { avg7: true, prior7: true },
      _count: { _all: true },
    });
    return rows
      .map((r) => ({
        genre: r.genre ?? '',
        games: r._count._all,
        avg7: r._sum.avg7 ?? 0,
        change7: percentChange(r._sum.avg7, r._sum.prior7),
      }))
      .sort((a, b) => (b.change7 ?? -Infinity) - (a.change7 ?? -Infinity));
  }

  async game(universeId: string): Promise<MarketGameDetailDto> {
    const now = this.clock();
    const u = await this.db.marketUniverse.findFirst({
      where: { universeId, hiddenAt: null, isDemo: this.isDemo },
    });
    if (!u) throw new AppError('not_found', 'This experience is not tracked.');
    const daily = await this.db.$queryRaw<{ day: Date; avg: number; peak: number }[]>`
      SELECT date_trunc('day', sampled_at) AS day, avg(playing)::float8 AS avg, max(playing)::int AS peak
      FROM market_samples
      WHERE universe_id = ${universeId} AND sampled_at > ${new Date(now.getTime() - 90 * DAY_MS)}
      GROUP BY 1 ORDER BY 1`;
    const charts = await this.db.marketChartObservation.findMany({
      where: { universeId, isSponsored: false },
      orderBy: { observedAt: 'desc' },
      take: 20,
    });
    return {
      game: gameDto(u, now),
      daily: daily.map((d) => ({
        day: d.day.toISOString().slice(0, 10),
        avg: Math.round(d.avg * 10) / 10,
        peak: d.peak,
      })),
      charts: charts.map((c) => ({
        sortId: c.sortId,
        filters: c.filters,
        rank: c.rank,
        observedAt: c.observedAt.toISOString(),
      })),
      isDemo: this.isDemo,
    };
  }

  /**
   * Public games like this one, by genre and size, with how they compare. Null when Market does
   * not track the game yet.
   */
  async similar(universeId: string) {
    const now = this.clock();
    const game = await this.db.marketUniverse.findFirst({
      where: { universeId, hiddenAt: null, isDemo: this.isDemo },
    });
    if (!game) return null;
    const candidates = await this.db.marketUniverse.findMany({
      where: {
        hiddenAt: null,
        isDemo: this.isDemo,
        avg7: { not: null },
        ...(game.genre ? { genre: game.genre } : {}),
      },
      orderBy: { avg7: 'desc' },
      take: CANDIDATES,
    });
    return { ...comparePeers(game, candidates, now), isDemo: this.isDemo };
  }

  /** Adds a game someone asked to follow, from a roblox.com link or a place id. */
  async track(link: string): Promise<{ universeId: string }> {
    if (!this.source) {
      throw new AppError('provider_unavailable', 'Market is not collecting on this server yet.');
    }
    const placeId =
      /roblox\.com\/(?:[a-z]{2}\/)?games\/(\d{1,20})/i.exec(link)?.[1] ??
      (/^\d{1,20}$/.test(link) ? link : null);
    if (!placeId)
      throw new AppError('validation_failed', 'Paste a roblox.com game link or a place id.');
    const universeId = await this.source.universeOfPlace(placeId);
    if (!universeId) throw new AppError('not_found', 'Roblox has no public game for that link.');
    await this.db.marketUniverse.upsert({
      where: { universeId },
      create: {
        universeId,
        rootPlaceId: placeId,
        name: 'Waiting for first sample',
        source: this.isDemo ? 'demo' : 'request',
        isDemo: this.isDemo,
        tier: 'COLD',
        nextSampleAt: this.clock(),
      },
      update: {},
    });
    return { universeId };
  }
}
