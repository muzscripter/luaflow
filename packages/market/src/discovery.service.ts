import {
  AppError,
  MARKET_OPPORTUNITY_KINDS,
  MARKET_SECTIONS,
  MARKET_SECTION_PRESETS,
  MarketFinderQuerySchema,
  type MarketCardDto,
  type MarketCompareResponse,
  type MarketDailyPoint,
  type MarketDiscoverQuery,
  type MarketDiscoverResponse,
  type MarketFacetsDto,
  type MarketFinderInput,
  type MarketFinderQuery,
  type MarketFinderResponse,
  type MarketIntelDto,
  type MarketMomentum,
  type MarketOpportunitiesQuery,
  type MarketOpportunitiesResponse,
  type MarketOpportunityKind,
  type MarketProfileDto,
  type MarketThemeDto,
  type MarketThemesResponse,
  type MarketStudioCardDto,
  type MarketStudioDetailDto,
  type MarketStudiosQuery,
  type MarketStudiosResponse,
  type MarketWindow,
} from '@luaflow/contracts';
import { Prisma, type DatabaseClient } from '@luaflow/db';
import { explain } from './explain.js';
import { gameDto, type MarketUniverseRow } from './market.service.js';
import { storedLinks, themeWords, visitMinutes } from './profile.js';
import {
  MIN_COVERAGE,
  SHRINK,
  TIER_INTERVAL_MS,
  foundEarly,
  opportunityScore,
  percentChange,
} from './scoring.js';
import type { MarketSource } from './source.js';

const DAY_MS = 86_400_000;
const SECTION_SIZE = 12;
const OPPORTUNITY_PAGE = 12;
const STUDIO_PAGE = 24;
/** A discovery row this thin is topped up from Roblox's own chart while our history builds. */
const THIN_SECTION = 6;
const SECTION_FALLBACK = {
  trending: { sortId: 'top-trending', label: 'roblox-trending' },
  rising: { sortId: 'up-and-coming', label: 'roblox-up-and-coming' },
} as const;
const THEME_MIN_GAMES = 3;
/** The worker's collector tick (apps/worker). Told to pages so they can say when the next read is. */
const CADENCE = {
  tickMinutes: 5,
  hotMinutes: TIER_INTERVAL_MS.HOT / 60_000,
  coldMinutes: TIER_INTERVAL_MS.COLD / 60_000,
};
/** Trending rows need real growth over the window, so a big steady game is not "trending". */
const TRENDING_MIN_GROWTH_PCT = 5;
const GROWTH_FILTER: Record<MarketWindow, 'minGrowth24h' | 'minGrowth7d' | 'minGrowth30d'> = {
  '24h': 'minGrowth24h',
  '7d': 'minGrowth7d',
  '30d': 'minGrowth30d',
};

const WINDOW_COLUMNS: Record<
  MarketWindow,
  { avg: Prisma.Sql; prior: Prisma.Sql; visitsGain: Prisma.Sql }
> = {
  '24h': {
    avg: Prisma.sql`avg_1`,
    prior: Prisma.sql`prior_1`,
    visitsGain: Prisma.sql`visits_gain_1`,
  },
  '7d': {
    avg: Prisma.sql`avg_7`,
    prior: Prisma.sql`prior_7`,
    visitsGain: Prisma.sql`visits_gain_7`,
  },
  '30d': {
    avg: Prisma.sql`avg_30`,
    prior: Prisma.sql`prior_30`,
    visitsGain: Prisma.sql`visits_gain_30`,
  },
};

/** Growth over the day before, used for the week's lists until a game has a comparable week. */
const DAY_FALLBACK_WEIGHT = 0.5;

/**
 * The week counts as comparable from this coverage on, the same line `opportunityScore` and
 * `momentumOf` use, so a game's rank and its classification read the same comparison.
 */
const WEEK_BASIS_COVERAGE = MIN_COVERAGE / 2;
const weekReady = Prisma.sql`(prior_7 IS NOT NULL AND avg_7 IS NOT NULL AND coverage_7 >= ${WEEK_BASIS_COVERAGE})`;

/**
 * SQL for growth over a window. For the 7-day window a game without a comparable week (too few
 * readings in either week) falls back to its last 24 hours against the 24 before, at half
 * weight, so games growing right now rank from their second day instead of waiting two weeks.
 * Growth, gain, average and prior all switch together. Null where neither exists.
 */
function growthSql(window: MarketWindow): {
  growth: Prisma.Sql;
  gain: Prisma.Sql;
  avg: Prisma.Sql;
} {
  const { avg, prior } = WINDOW_COLUMNS[window];
  const growth = Prisma.sql`ln((${avg} + ${SHRINK}) / (${prior} + ${SHRINK}))`;
  const gain = Prisma.sql`(${avg} - ${prior})`;
  if (window !== '7d') return { growth, gain, avg };
  const day = WINDOW_COLUMNS['24h'];
  return {
    growth: Prisma.sql`(CASE WHEN ${weekReady} THEN ${growth} ELSE ${DAY_FALLBACK_WEIGHT} * ln((${day.avg} + ${SHRINK}) / (${day.prior} + ${SHRINK})) END)`,
    gain: Prisma.sql`(CASE WHEN ${weekReady} THEN ${gain} ELSE (${day.avg} - ${day.prior}) END)`,
    avg: Prisma.sql`(CASE WHEN ${weekReady} THEN ${avg} ELSE ${day.avg} END)`,
  };
}

function priorSql(window: MarketWindow): Prisma.Sql {
  const { prior } = WINDOW_COLUMNS[window];
  return window === '7d'
    ? Prisma.sql`(CASE WHEN ${weekReady} THEN ${prior} ELSE ${WINDOW_COLUMNS['24h'].prior} END)`
    : prior;
}

/** A card's change over the selected window, with the same day fallback as the 7-day SQL. */
function windowChange(card: MarketCardDto, window: MarketWindow): number | null {
  if (window === '24h') return card.change1;
  if (window === '30d') return card.change30;
  return card.change7 ?? card.change1;
}

const toNumber = (v: bigint | null) => (v === null ? null : Number(v));
const iso = (d: Date | null) => d?.toISOString() ?? null;
const isMomentum = (v: string | null): v is MarketMomentum =>
  v !== null &&
  ['breakout', 'accelerating', 'emerging', 'declining', 'established', 'steady'].includes(v);
const like = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** A tracked game as a discovery card. */
export function cardDto(u: MarketUniverseRow, now: Date): MarketCardDto {
  const card: MarketCardDto = {
    ...gameDto(u, now),
    creatorId: u.creatorId,
    subgenre: u.subgenre,
    thumbnailUrl: u.thumbnailUrl,
    maxPlayers: u.maxPlayers,
    upVotes: u.upVotes,
    downVotes: u.downVotes,
    avg1: u.avg1,
    change1: percentChange(u.avg1, u.prior1),
    avg30: u.avg30,
    change30: percentChange(u.avg30, u.prior30),
    visitsGain1: toNumber(u.visitsGain1),
    visitsGain7: toNumber(u.visitsGain7),
    visitsGain30: toNumber(u.visitsGain30),
    peakPlaying: u.peakPlaying,
    peakAt: iso(u.peakAt),
    firstSeenAt: u.firstSeenAt.toISOString(),
    firstPlaying: u.firstPlaying,
    opportunity: u.opportunity,
    momentum: isMomentum(u.momentum) ? u.momentum : null,
    foundEarly: foundEarly({
      firstPlaying: u.firstPlaying,
      firstSeenAt: u.firstSeenAt,
      avg7: u.avg7,
      now,
    }),
    why: null,
  };
  card.why = explain(card, now)[0]?.text ?? null;
  return card;
}

function signalsOf(u: MarketUniverseRow) {
  return {
    avg1: u.avg1,
    prior1: u.prior1,
    avg7: u.avg7,
    prior7: u.prior7,
    coverage7: u.coverage7,
    avg30: u.avg30,
    prior30: u.prior30,
    visits: toNumber(u.visits),
    visitsGain7: toNumber(u.visitsGain7),
    upVotes: u.upVotes,
    downVotes: u.downVotes,
    createdAt: u.robloxCreatedAt,
  };
}

/**
 * Market discovery reads: the finder, discovery sections, opportunities, game intelligence,
 * compare and studios. Global public data; any signed-in person may read it.
 */
export class MarketDiscoveryService {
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

  private where(q: MarketFinderQuery, now: Date): Prisma.Sql {
    const c: Prisma.Sql[] = [
      Prisma.sql`hidden_at IS NULL`,
      Prisma.sql`is_demo = ${this.isDemo}`,
      Prisma.sql`sampled_at IS NOT NULL`,
    ];
    if (q.q) c.push(Prisma.sql`(name ILIKE ${like(q.q)} OR creator_name ILIKE ${like(q.q)})`);
    if (q.genre) c.push(Prisma.sql`genre = ${q.genre}`);
    if (q.subgenre) c.push(Prisma.sql`subgenre = ${q.subgenre}`);
    if (q.tag) c.push(Prisma.sql`${q.tag} = ANY(tags)`);
    if (q.creator) c.push(Prisma.sql`creator_name ILIKE ${like(q.creator)}`);
    if (q.momentum?.length) c.push(Prisma.sql`momentum IN (${Prisma.join(q.momentum)})`);
    if (q.minPlaying !== undefined) c.push(Prisma.sql`playing >= ${q.minPlaying}`);
    if (q.maxPlaying !== undefined) c.push(Prisma.sql`playing <= ${q.maxPlaying}`);
    const growth = (w: MarketWindow, min?: number, max?: number) => {
      const { gain } = growthSql(w);
      const pct = Prisma.sql`(${gain} * 100.0 / NULLIF(${priorSql(w)}, 0))`;
      if (min !== undefined) c.push(Prisma.sql`${pct} >= ${min}`);
      if (max !== undefined) c.push(Prisma.sql`${pct} <= ${max}`);
    };
    growth('24h', q.minGrowth24h, q.maxGrowth24h);
    growth('7d', q.minGrowth7d, q.maxGrowth7d);
    growth('30d', q.minGrowth30d, q.maxGrowth30d);
    if (q.minVisits !== undefined) c.push(Prisma.sql`visits >= ${q.minVisits}`);
    if (q.maxVisits !== undefined) c.push(Prisma.sql`visits <= ${q.maxVisits}`);
    if (q.minVisitGrowth7d !== undefined) {
      c.push(
        Prisma.sql`visits_gain_7 * 100.0 / NULLIF(visits - visits_gain_7, 0) >= ${q.minVisitGrowth7d}`,
      );
    }
    if (q.minLikes !== undefined) c.push(Prisma.sql`up_votes >= ${q.minLikes}`);
    if (q.maxDislikes !== undefined) c.push(Prisma.sql`down_votes <= ${q.maxDislikes}`);
    const ratio = Prisma.sql`(up_votes * 100.0 / NULLIF(up_votes + down_votes, 0))`;
    if (q.minLikeRatio !== undefined) c.push(Prisma.sql`${ratio} >= ${q.minLikeRatio}`);
    if (q.maxLikeRatio !== undefined) c.push(Prisma.sql`${ratio} <= ${q.maxLikeRatio}`);
    if (q.createdAfter) c.push(Prisma.sql`roblox_created_at >= ${new Date(q.createdAfter)}`);
    if (q.createdBefore) {
      c.push(Prisma.sql`roblox_created_at < ${new Date(Date.parse(q.createdBefore) + DAY_MS)}`);
    }
    if (q.discoveredAfter) c.push(Prisma.sql`first_seen_at >= ${new Date(q.discoveredAfter)}`);
    if (q.discoveredBefore) {
      c.push(Prisma.sql`first_seen_at < ${new Date(Date.parse(q.discoveredBefore) + DAY_MS)}`);
    }
    const share = Prisma.sql`(playing * 100.0 / NULLIF(peak_playing, 0))`;
    if (q.minPeakShare !== undefined) c.push(Prisma.sql`${share} >= ${q.minPeakShare}`);
    if (q.maxPeakShare !== undefined) c.push(Prisma.sql`${share} <= ${q.maxPeakShare}`);
    if (q.minOpportunity !== undefined) c.push(Prisma.sql`opportunity >= ${q.minOpportunity}`);
    if (q.foundEarly) {
      c.push(Prisma.sql`first_playing < 1000 AND avg_7 >= 100
        AND avg_7 >= 3 * GREATEST(first_playing, 10)
        AND first_seen_at <= ${new Date(now.getTime() - 3 * DAY_MS)}`);
    }
    const { visitsGain } = WINDOW_COLUMNS[q.window];
    const { growth: g, gain } = growthSql(q.window);
    // A name or theme-tag search lists every match; growth sorts then put games without history
    // last, so a theme's newly tracked games still show.
    if (!q.q && !q.tag && ['trending', 'growth', 'gain', 'drop'].includes(q.sort)) {
      c.push(Prisma.sql`${g} IS NOT NULL`);
    }
    if (!q.q && q.sort === 'visits-gain') {
      c.push(Prisma.sql`${visitsGain} IS NOT NULL AND ${visitsGain} > 0`);
    }
    // "Recently discovered": games Roblox shows as created or updated in the last 30 days.
    if (q.sort === 'discovered') {
      c.push(
        Prisma.sql`COALESCE(roblox_updated_at, roblox_created_at) >= ${new Date(now.getTime() - 30 * DAY_MS)}`,
      );
    }
    if (q.sort === 'drop') c.push(Prisma.sql`${gain} < 0 AND ${priorSql(q.window)} >= 100`);
    if (q.sort === 'gain') c.push(Prisma.sql`${gain} > 0`);
    return Prisma.join(c, ' AND ');
  }

  private orderBy(q: MarketFinderQuery): Prisma.Sql {
    const { visitsGain } = WINDOW_COLUMNS[q.window];
    const { growth, gain, avg } = growthSql(q.window);
    const expr: Record<MarketFinderQuery['sort'], Prisma.Sql> = {
      trending: Prisma.sql`${growth} * log(${avg} + 10)`,
      growth,
      gain,
      drop: Prisma.sql`-(${gain})`,
      popularity: Prisma.sql`playing`,
      visits: Prisma.sql`visits`,
      'visits-gain': visitsGain,
      engagement: Prisma.sql`CASE WHEN up_votes + down_votes >= 100
        THEN up_votes * 1.0 / (up_votes + down_votes) END`,
      newest: Prisma.sql`roblox_created_at`,
      discovered: Prisma.sql`COALESCE(roblox_updated_at, roblox_created_at)`,
      opportunity: Prisma.sql`opportunity`,
    };
    const dir = q.order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    return Prisma.sql`${expr[q.sort]} ${dir} NULLS LAST, playing DESC NULLS LAST, universe_id`;
  }

  private async rowsByIds(ids: string[]): Promise<MarketUniverseRow[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.marketUniverse.findMany({ where: { universeId: { in: ids } } });
    const byId = new Map(rows.map((r) => [r.universeId, r]));
    return ids.flatMap((id) => {
      const r = byId.get(id);
      return r ? [r] : [];
    });
  }

  private async search(q: MarketFinderQuery) {
    const now = this.clock();
    const rows = await this.db.$queryRaw<{ universe_id: string; total: bigint }[]>`
      SELECT universe_id, count(*) OVER () AS total
      FROM market_universes
      WHERE ${this.where(q, now)}
      ORDER BY ${this.orderBy(q)}
      LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`;
    let total = Number(rows[0]?.total ?? 0);
    if (rows.length === 0 && q.page > 1) {
      // Past the last page: still report the total so the pager can step back.
      const count = await this.db.$queryRaw<{ total: bigint }[]>`
        SELECT count(*) AS total FROM market_universes WHERE ${this.where(q, now)}`;
      total = Number(count[0]?.total ?? 0);
    }
    const found = await this.rowsByIds(rows.map((r) => r.universe_id));
    return { rows: found, total, now };
  }

  private async meta() {
    const tracked = await this.db.marketUniverse.count({
      where: { hiddenAt: null, isDemo: this.isDemo },
    });
    const last = await this.db.marketUniverse.findFirst({
      where: { isDemo: this.isDemo, sampledAt: { not: null } },
      orderBy: { sampledAt: 'desc' },
      select: { sampledAt: true },
    });
    return {
      tracked,
      observedAt: iso(last?.sampledAt ?? null),
      isDemo: this.isDemo,
      collecting: this.source !== null,
      cadence: CADENCE,
    };
  }

  async finder(q: MarketFinderQuery): Promise<MarketFinderResponse> {
    const { rows, total, now } = await this.search(q);
    return {
      games: rows.map((u) => cardDto(u, now)),
      total,
      page: q.page,
      pageSize: q.pageSize,
      ...(await this.meta()),
    };
  }

  private preset(input: Partial<MarketFinderInput>): MarketFinderQuery {
    return MarketFinderQuerySchema.parse(
      Object.fromEntries(
        Object.entries(input)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => [k, String(v)]),
      ),
    );
  }

  async discover(query: MarketDiscoverQuery): Promise<MarketDiscoverResponse> {
    const sections = await Promise.all(
      MARKET_SECTIONS.map(async (key) => {
        const q = this.preset({
          ...MARKET_SECTION_PRESETS[key],
          ...(key === 'trending' ? { [GROWTH_FILTER[query.window]]: TRENDING_MIN_GROWTH_PCT } : {}),
          window: query.window,
          genre: query.genre,
          pageSize: SECTION_SIZE,
        });
        const { rows, total, now } = await this.search(q);
        const games = rows.map((u) => cardDto(u, now));
        const fallback = key === 'trending' || key === 'rising' ? SECTION_FALLBACK[key] : null;
        if (!fallback || games.length >= THIN_SECTION) {
          return { key, games, total, fallback: null };
        }
        const extra = await this.chartGames(fallback.sortId, query.genre, SECTION_SIZE * 2);
        const have = new Set(games.map((g) => g.universeId));
        // Chart games top the row up only while they are not known to be flat or shrinking:
        // a big steady game on Roblox's chart is not "trending" here.
        // Unknown change (no readings yet) is let through, as before.
        const notShrinking = (c: MarketCardDto) => (windowChange(c, query.window) ?? 1) > 0;
        const added = extra
          .filter((u) => !have.has(u.universeId))
          .map((u) => cardDto(u, now))
          .filter(notShrinking)
          .slice(0, SECTION_SIZE);
        const merged = [...games, ...added].slice(0, SECTION_SIZE);
        return {
          key,
          games: merged,
          total: Math.max(total, merged.length),
          fallback: added.length > 0 ? fallback.label : null,
        };
      }),
    );
    const scored = await this.db.marketUniverse.count({
      where: {
        hiddenAt: null,
        isDemo: this.isDemo,
        prior7: { not: null },
        coverage7: { gte: MIN_COVERAGE },
      },
    });
    return { sections, scored, ...(await this.meta()) };
  }

  /** Tracked games on Roblox's latest reading of one chart, in chart order. */
  private async chartGames(sortId: string, genre: string | undefined, take: number) {
    const latest = await this.db.marketChartObservation.findFirst({
      where: { sortId },
      orderBy: { observedAt: 'desc' },
      select: { observedAt: true, filters: true },
    });
    if (!latest) return [];
    const entries = await this.db.marketChartObservation.findMany({
      where: { sortId, filters: latest.filters, observedAt: latest.observedAt, isSponsored: false },
      orderBy: { rank: 'asc' },
      select: { universeId: true },
    });
    const rows = await this.rowsByIds(entries.map((e) => e.universeId));
    return rows
      .filter(
        (r) =>
          r.hiddenAt === null &&
          r.sampledAt !== null &&
          r.isDemo === this.isDemo &&
          (!genre || r.genre === genre),
      )
      .slice(0, take);
  }

  /**
   * Themes gaining players: words shared by game names ("bike") and Roblox subgenres, ranked by
   * the combined week-over-week change of their games plus how many sit on Roblox's Trending
   * and Up-and-coming charts now. A theme needs three or more games.
   */
  async themes(): Promise<MarketThemesResponse> {
    const rows = await this.db.marketUniverse.findMany({
      where: { hiddenAt: null, isDemo: this.isDemo, sampledAt: { not: null }, avg7: { gte: 20 } },
      select: {
        universeId: true,
        name: true,
        subgenre: true,
        iconUrl: true,
        avg7: true,
        prior7: true,
        coverage7: true,
        tags: true,
      },
      orderBy: { avg7: 'desc' },
      take: 5000,
    });
    const onCharts = new Set<string>();
    for (const sortId of ['top-trending', 'up-and-coming']) {
      for (const r of await this.chartGames(sortId, undefined, 100)) onCharts.add(r.universeId);
    }
    type Kind = 'tag' | 'word' | 'subgenre';
    const groups = new Map<string, { kind: Kind; rows: typeof rows }>();
    const add = (key: string, kind: Kind, r: (typeof rows)[number]) => {
      const g = groups.get(`${kind}:${key}`) ?? { kind, rows: [] };
      g.rows.push(r);
      groups.set(`${kind}:${key}`, g);
    };
    for (const r of rows) {
      // Stored theme tags (themes.ts) once the nightly job has run; name words until then.
      if (r.tags.length > 0) for (const t of r.tags) add(t, 'tag', r);
      else for (const w of themeWords(r.name)) add(w, 'word', r);
      if (r.subgenre) add(r.subgenre, 'subgenre', r);
    }
    const themes: (MarketThemeDto & { rank: number })[] = [];
    for (const [key, g] of groups) {
      // Too few games is noise; a word in a fifth of all games ("sample", "story") says nothing.
      if (g.rows.length < THEME_MIN_GAMES || g.rows.length > Math.max(10, rows.length / 5)) {
        continue;
      }
      const scored = g.rows.filter(
        (r) => r.prior7 !== null && r.avg7 !== null && (r.coverage7 ?? 0) >= MIN_COVERAGE,
      );
      const now7 = scored.reduce((s, r) => s + (r.avg7 ?? 0), 0);
      const prior7 = scored.reduce((s, r) => s + (r.prior7 ?? 0), 0);
      const change7 = scored.length >= 2 && prior7 >= 100 ? percentChange(now7, prior7) : null;
      const charted = g.rows.filter((r) => onCharts.has(r.universeId)).length;
      if ((change7 ?? 0) <= 0 && charted < 2) continue;
      const avg7 = g.rows.reduce((s, r) => s + (r.avg7 ?? 0), 0);
      themes.push({
        theme: key.slice(key.indexOf(':') + 1),
        kind: g.kind,
        games: g.rows.length,
        scored: scored.length,
        change7,
        avg7: Math.round(avg7),
        onCharts: charted,
        top: g.rows
          .slice(0, 4)
          .map((r) => ({ universeId: r.universeId, name: r.name, iconUrl: r.iconUrl })),
        // Growth matters most; chart presence fills in while our history is short.
        rank: Math.max(0, change7 ?? 0) * Math.log10(avg7 + 10) + charted * 15,
      });
    }
    themes.sort((a, b) => b.rank - a.rank);
    return {
      themes: themes.slice(0, 16).map(({ rank: _rank, ...t }) => t),
      isDemo: this.isDemo,
    };
  }

  async facets(): Promise<MarketFacetsDto> {
    const base = { hiddenAt: null, isDemo: this.isDemo, sampledAt: { not: null } };
    const genres = await this.db.marketUniverse.groupBy({
      by: ['genre'],
      where: { ...base, genre: { not: null } },
      _count: { _all: true },
    });
    const subgenres = await this.db.marketUniverse.groupBy({
      by: ['subgenre', 'genre'],
      where: { ...base, subgenre: { not: null } },
      _count: { _all: true },
    });
    return {
      genres: genres
        .map((g) => ({ name: g.genre ?? '', games: g._count._all }))
        .sort((a, b) => b.games - a.games),
      subgenres: subgenres
        .map((g) => ({ name: g.subgenre ?? '', genre: g.genre, games: g._count._all }))
        .sort((a, b) => b.games - a.games)
        .slice(0, 120),
    };
  }

  private async dailyOf(
    universeIds: string[],
    since: Date | null,
  ): Promise<Map<string, MarketDailyPoint[]>> {
    const out = new Map<string, MarketDailyPoint[]>();
    if (universeIds.length === 0) return out;
    const rows = await this.db.marketDaily.findMany({
      where: { universeId: { in: universeIds }, ...(since ? { day: { gte: since } } : {}) },
      orderBy: { day: 'asc' },
    });
    for (const r of rows) {
      const list = out.get(r.universeId) ?? [];
      list.push({
        day: r.day.toISOString().slice(0, 10),
        avg: Math.round(r.avg * 10) / 10,
        peak: r.peak,
        low: r.low,
      });
      out.set(r.universeId, list);
    }
    return out;
  }

  private opportunityQuery(kind: MarketOpportunityKind, q: MarketOpportunitiesQuery) {
    const common = {
      genre: q.genre,
      maxPlaying: q.maxPlaying,
      page: q.page,
      pageSize: OPPORTUNITY_PAGE,
    };
    switch (kind) {
      case 'all':
        return this.preset({
          ...common,
          momentum: 'breakout,accelerating,emerging,steady',
          minOpportunity: 1,
          sort: 'opportunity',
        });
      case 'found-early':
        return this.preset({ ...common, foundEarly: 'true', sort: 'opportunity' });
      case 'declining':
        return this.preset({ ...common, momentum: 'declining', sort: 'drop' });
      default:
        return this.preset({ ...common, momentum: kind, sort: 'opportunity' });
    }
  }

  async opportunities(q: MarketOpportunitiesQuery): Promise<MarketOpportunitiesResponse> {
    const { rows, total, now } = await this.search(this.opportunityQuery(q.kind, q));
    const daily = await this.dailyOf(
      rows.map((r) => r.universeId),
      new Date(now.getTime() - 30 * DAY_MS),
    );
    const counts = Object.fromEntries(
      await Promise.all(
        MARKET_OPPORTUNITY_KINDS.map(async (kind) => {
          const query = this.opportunityQuery(kind, { ...q, page: 1 });
          const r = await this.db.$queryRaw<{ total: bigint }[]>`
            SELECT count(*) AS total FROM market_universes WHERE ${this.where(query, now)}`;
          return [kind, Number(r[0]?.total ?? 0)];
        }),
      ),
    ) as Record<MarketOpportunityKind, number>;
    return {
      cards: rows.map((u) => {
        const game = cardDto(u, now);
        const score = opportunityScore(signalsOf(u), now);
        return {
          game,
          parts: score?.parts ?? [],
          confidence: score?.confidence ?? null,
          reasons: explain(game, now),
          daily: daily.get(u.universeId) ?? [],
          daysToPeak:
            u.peakAt && u.firstPlaying !== null
              ? Math.round(((u.peakAt.getTime() - u.firstSeenAt.getTime()) / DAY_MS) * 10) / 10
              : null,
          basis: score?.basis ?? null,
        };
      }),
      total,
      page: q.page,
      pageSize: OPPORTUNITY_PAGE,
      counts,
      ...(await this.meta()),
    };
  }

  private async tracked(universeId: string) {
    const u = await this.db.marketUniverse.findFirst({
      where: { universeId, hiddenAt: null, isDemo: this.isDemo },
    });
    if (!u) throw new AppError('not_found', 'This experience is not tracked.');
    return u;
  }

  async intel(universeId: string): Promise<MarketIntelDto> {
    const now = this.clock();
    const u = await this.tracked(universeId);
    const game = cardDto(u, now);
    const hourly = await this.db.$queryRaw<{ at: Date; avg: number; peak: number }[]>`
      SELECT date_trunc('hour', sampled_at) AS at, avg(playing)::float8 AS avg, max(playing)::int AS peak
      FROM market_samples
      WHERE universe_id = ${universeId} AND sampled_at > ${new Date(now.getTime() - 7 * DAY_MS)}
      GROUP BY 1 ORDER BY 1`;
    const daily = (await this.dailyOf([universeId], null)).get(universeId) ?? [];
    const charts = await this.db.marketChartObservation.findMany({
      where: { universeId, isSponsored: false },
      orderBy: { observedAt: 'desc' },
      take: 20,
    });
    const firstCharts = await this.db.marketChartObservation.groupBy({
      by: ['sortId'],
      where: { universeId, isSponsored: false },
      _min: { observedAt: true, rank: true },
    });
    const milestones: MarketIntelDto['milestones'] = [];
    if (u.robloxCreatedAt) {
      milestones.push({
        at: u.robloxCreatedAt.toISOString(),
        kind: 'created',
        text: 'Created on Roblox',
      });
    }
    milestones.push({
      at: u.firstSeenAt.toISOString(),
      kind: 'discovered',
      text:
        u.firstPlaying !== null
          ? `First read by shipLua at ${u.firstPlaying.toLocaleString('en')} players`
          : 'Added to shipLua tracking',
    });
    for (const c of firstCharts) {
      if (!c._min.observedAt) continue;
      milestones.push({
        at: c._min.observedAt.toISOString(),
        kind: 'chart',
        text: `First seen in Roblox's ${c.sortId.replaceAll('-', ' ')} chart (best rank #${c._min.rank ?? '?'})`,
      });
    }
    // A threshold counts only when our own data shows the game below it first.
    for (const threshold of [1_000, 10_000, 100_000]) {
      const firstBelow = daily.findIndex((d) => d.avg < threshold);
      if (firstBelow === -1) continue;
      const crossed = daily.slice(firstBelow).find((d) => d.avg >= threshold);
      if (crossed) {
        milestones.push({
          at: `${crossed.day}T00:00:00.000Z`,
          kind: 'threshold',
          text: `Daily average passed ${threshold.toLocaleString('en')} players`,
        });
      }
    }
    if (u.peakAt && u.peakPlaying !== null) {
      milestones.push({
        at: u.peakAt.toISOString(),
        kind: 'peak',
        text: `Highest count we have read: ${u.peakPlaying.toLocaleString('en')} players`,
      });
    }
    if (u.robloxUpdatedAt) {
      milestones.push({
        at: u.robloxUpdatedAt.toISOString(),
        kind: 'updated',
        text: 'Last updated on Roblox',
      });
    }
    milestones.sort((a, b) => a.at.localeCompare(b.at));

    const related = await this.db.marketRelated.findMany({
      where: { universeId },
      orderBy: { rank: 'asc' },
      take: 24,
    });
    let similarRows = (await this.rowsByIds(related.map((r) => r.relatedId))).filter(
      (r) => r.hiddenAt === null && r.sampledAt !== null,
    );
    let similarSource: MarketIntelDto['similarSource'] =
      similarRows.length > 0 ? 'related' : 'none';
    if (similarRows.length < 4 && (u.subgenre || u.genre)) {
      const more = await this.db.marketUniverse.findMany({
        where: {
          hiddenAt: null,
          isDemo: this.isDemo,
          sampledAt: { not: null },
          universeId: { notIn: [universeId, ...similarRows.map((r) => r.universeId)] },
          ...(u.subgenre ? { subgenre: u.subgenre } : { genre: u.genre }),
        },
        orderBy: { avg7: { sort: 'desc', nulls: 'last' } },
        take: 8 - similarRows.length,
      });
      if (more.length > 0 && similarSource === 'none') similarSource = 'genre';
      similarRows = [...similarRows, ...more];
    }
    const score = opportunityScore(signalsOf(u), now);
    const earning = await this.db.marketChartObservation.aggregate({
      where: {
        universeId,
        sortId: 'top-earning',
        isSponsored: false,
        observedAt: { gte: new Date(now.getTime() - 7 * DAY_MS) },
      },
      _min: { rank: true },
    });
    return {
      game,
      profile: this.profileOf(u, earning._min.rank),
      hourly: hourly.map((h) => ({
        at: h.at.toISOString(),
        avg: Math.round(h.avg * 10) / 10,
        peak: h.peak,
      })),
      daily,
      milestones,
      parts: score?.parts ?? [],
      confidence: score?.confidence ?? null,
      reasons: explain(game, now),
      similar: similarRows.slice(0, 8).map((r) => cardDto(r, now)),
      similarSource,
      charts: charts.map((c) => ({
        sortId: c.sortId,
        filters: c.filters,
        rank: c.rank,
        observedAt: c.observedAt.toISOString(),
      })),
      isDemo: this.isDemo,
    };
  }

  private profileOf(u: MarketUniverseRow, topEarningRank: number | null): MarketProfileDto {
    const visits7 = toNumber(u.visitsGain7);
    const visits1 = toNumber(u.visitsGain1);
    const week = visitMinutes(u.avg7, visits7 === null ? null : visits7 / 7);
    const day = week === null ? visitMinutes(u.avg1, visits1) : null;
    const visits = toNumber(u.visits);
    const favorites = toNumber(u.favorites);
    const links = [...storedLinks(u.links), ...storedLinks(u.groupLinks)];
    return {
      robloxUrl: `https://www.roblox.com/games/${u.rootPlaceId}`,
      communityUrl:
        u.creatorId && u.creatorType === 'Group'
          ? `https://www.roblox.com/communities/${u.creatorId}`
          : u.creatorId && u.creatorType === 'User'
            ? `https://www.roblox.com/users/${u.creatorId}/profile`
            : null,
      communityMembers: u.groupMembers,
      links: links.filter((l, i) => links.findIndex((o) => o.url === l.url) === i),
      passes:
        u.passCount === null
          ? null
          : {
              count: u.passCount,
              minPrice: u.passMinPrice,
              medianPrice: u.passMedianPrice,
              maxPrice: u.passMaxPrice,
            },
      profiledAt: iso(u.profiledAt),
      estimates: {
        visitMinutes: week ?? day,
        visitBasis: week !== null ? '7d' : day !== null ? '24h' : null,
        visitsPerDay:
          week !== null && visits7 !== null
            ? Math.round(visits7 / 7)
            : day !== null
              ? visits1
              : null,
        favoritesPer1kVisits:
          visits !== null && favorites !== null && visits >= 10_000
            ? Math.round((favorites / visits) * 10_000) / 10
            : null,
        topEarningRank,
      },
    };
  }

  async compare(ids: string[]): Promise<MarketCompareResponse> {
    const now = this.clock();
    const rows = (await this.rowsByIds(ids)).filter(
      (r) => r.hiddenAt === null && r.isDemo === this.isDemo,
    );
    const daily = await this.dailyOf(
      rows.map((r) => r.universeId),
      null,
    );
    return {
      games: rows.map((u) => ({ game: cardDto(u, now), daily: daily.get(u.universeId) ?? [] })),
      isDemo: this.isDemo,
    };
  }

  private studioSql(where: Prisma.Sql) {
    return Prisma.sql`
      SELECT creator_type, creator_id, max(creator_name) AS name, count(*)::int AS games,
        coalesce(sum(playing), 0)::float8 AS playing,
        coalesce(sum(avg_7), 0)::float8 AS avg7,
        sum(avg_7) FILTER (WHERE prior_7 IS NOT NULL AND coverage_7 >= ${MIN_COVERAGE})::float8 AS now7,
        sum(prior_7) FILTER (WHERE prior_7 IS NOT NULL AND coverage_7 >= ${MIN_COVERAGE})::float8 AS prior7,
        min(first_seen_at) AS first_seen_at,
        (array_agg(universe_id ORDER BY avg_7 DESC NULLS LAST, playing DESC NULLS LAST))[1:3] AS top_ids
      FROM market_universes
      WHERE hidden_at IS NULL AND is_demo = ${this.isDemo} AND sampled_at IS NOT NULL
        AND creator_id IS NOT NULL AND creator_type IN ('User', 'Group') AND ${where}
      GROUP BY creator_type, creator_id`;
  }

  private async studioCards(
    rows: {
      creator_type: string;
      creator_id: string;
      name: string | null;
      games: number;
      playing: number;
      avg7: number;
      now7: number | null;
      prior7: number | null;
      first_seen_at: Date;
      top_ids: string[] | null;
    }[],
  ): Promise<MarketStudioCardDto[]> {
    const tops = await this.rowsByIds(rows.flatMap((r) => r.top_ids ?? []));
    const byId = new Map(tops.map((t) => [t.universeId, t]));
    return rows.map((r) => ({
      type: r.creator_type === 'Group' ? 'Group' : 'User',
      creatorId: r.creator_id,
      name: r.name ?? 'Unknown creator',
      games: r.games,
      playing: r.playing,
      avg7: Math.round(r.avg7 * 10) / 10,
      change7: percentChange(r.now7, r.prior7),
      firstSeenAt: r.first_seen_at.toISOString(),
      top: (r.top_ids ?? []).flatMap((id) => {
        const t = byId.get(id);
        return t ? [{ universeId: id, name: t.name, iconUrl: t.iconUrl }] : [];
      }),
    }));
  }

  async studios(q: MarketStudiosQuery): Promise<MarketStudiosResponse> {
    const where = q.q ? Prisma.sql`creator_name ILIKE ${like(q.q)}` : Prisma.sql`TRUE`;
    const growth = Prisma.sql`(now7 - prior7) / NULLIF(prior7, 0)`;
    const order: Record<MarketStudiosQuery['sort'], Prisma.Sql> = {
      players: Prisma.sql`avg7 DESC, playing DESC`,
      growth: Prisma.sql`${growth} DESC NULLS LAST`,
      drops: Prisma.sql`${growth} ASC NULLS LAST`,
      games: Prisma.sql`games DESC, avg7 DESC`,
      new: Prisma.sql`first_seen_at DESC`,
    };
    const filter =
      q.sort === 'growth' || q.sort === 'drops' ? Prisma.sql`WHERE prior7 >= 100` : Prisma.empty;
    const rows = await this.db.$queryRaw<
      (Parameters<MarketDiscoveryService['studioCards']>[0][number] & { total: bigint })[]
    >`
      SELECT s.*, count(*) OVER () AS total FROM (${this.studioSql(where)}) s
      ${filter}
      ORDER BY ${order[q.sort]}, name
      LIMIT ${STUDIO_PAGE} OFFSET ${(q.page - 1) * STUDIO_PAGE}`;
    return {
      studios: await this.studioCards(rows),
      total: Number(rows[0]?.total ?? 0),
      page: q.page,
      pageSize: STUDIO_PAGE,
      isDemo: this.isDemo,
    };
  }

  async studio(type: 'User' | 'Group', creatorId: string): Promise<MarketStudioDetailDto> {
    const now = this.clock();
    const rows = await this.db.$queryRaw<Parameters<MarketDiscoveryService['studioCards']>[0]>`
      ${this.studioSql(Prisma.sql`creator_type = ${type} AND creator_id = ${creatorId}`)}`;
    const [studio] = await this.studioCards(rows);
    if (!studio) throw new AppError('not_found', 'No tracked games from this creator.');
    const games = await this.db.marketUniverse.findMany({
      where: {
        hiddenAt: null,
        isDemo: this.isDemo,
        sampledAt: { not: null },
        creatorType: type,
        creatorId,
      },
      orderBy: [
        { avg7: { sort: 'desc', nulls: 'last' } },
        { playing: { sort: 'desc', nulls: 'last' } },
      ],
      take: 100,
    });
    const daily = await this.db.$queryRaw<{ day: Date; avg: number; games: number }[]>`
      SELECT d.day, sum(d.avg)::float8 AS avg, count(*)::int AS games
      FROM market_daily d
      WHERE d.universe_id IN (${Prisma.join(games.map((g) => g.universeId))})
        AND d.day >= ${new Date(now.getTime() - 90 * DAY_MS)}
      GROUP BY d.day ORDER BY d.day`;
    return {
      studio,
      games: games.map((g) => cardDto(g, now)),
      daily: daily.map((d) => ({
        day: d.day.toISOString().slice(0, 10),
        avg: Math.round(d.avg * 10) / 10,
        games: d.games,
      })),
      url:
        type === 'Group'
          ? `https://www.roblox.com/communities/${creatorId}`
          : `https://www.roblox.com/users/${creatorId}/profile`,
      isDemo: this.isDemo,
    };
  }
}
