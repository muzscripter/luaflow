import { Prisma, type DatabaseClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { MARKET_CHART_SORTS } from '@luaflow/contracts';
import {
  BUCKET_HOURS,
  BUCKETS_PER_WEEK,
  MIN_COVERAGE,
  momentumOf,
  nextSampleAt,
  opportunityScore,
  tierFor,
  volatility,
} from './scoring.js';
import { median, socialLinks } from './profile.js';
import {
  MarketRateLimited,
  type ChartSnapshot,
  type MarketSource,
  type RelatedGame,
} from './source.js';

const DAY_MS = 86_400_000;
const CHART_EVERY_MS = 30 * 60_000;
const BATCH = 50;
/** Raw samples older than this are deleted; detail pages show at most 90 days. */
const SAMPLE_RETENTION_DAYS = 120;
const CHART_RETENTION_DAYS = 90;
/** How often one game's related list and one creator's game list are asked for again. */
const EXPAND_EVERY_MS = 7 * DAY_MS;
const SAMPLE_SELECT = {
  universeId: true,
  iconUrl: true,
  thumbnailUrl: true,
  sampledAt: true,
  peakPlaying: true,
} as const;
/** Games whose passes and group facts are refreshed per run, most played first. */
const PROFILES_PER_RUN = 3;
/** A 24-hour window counts when at least 5 of its 8 three-hour buckets have a reading. */
const MIN_DAY_BUCKETS = 5;

export interface CollectorResult {
  charts: number;
  chartErrors: number;
  sampled: number;
  hidden: number;
  scored: number;
  discovered: number;
  calls: number;
  rateLimited: boolean;
}

/**
 * Keeps Market's numbers current, run by the worker every few minutes:
 * 1. reads Roblox's charts every 30 minutes; every game seen joins the tracked set,
 *    and grows that set from related games and creator lists, and reads passes and groups,
 * 2. samples tracked games that are due, 50 per call, within a call budget,
 * 3. rescores what it sampled and re-tiers it,
 * 4. deletes old samples and chart readings.
 * A 429 ends the run; the caller waits before the next one.
 */
export class MarketCollector {
  private readonly clock: () => Date;
  private readonly maxCalls: number;
  private readonly chartEveryMs: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly source: MarketSource,
    options: { clock?: () => Date; maxCalls?: number; chartEveryMs?: number } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.maxCalls = options.maxCalls ?? 40;
    this.chartEveryMs = options.chartEveryMs ?? CHART_EVERY_MS;
  }

  async run(): Promise<CollectorResult> {
    const result: CollectorResult = {
      charts: 0,
      chartErrors: 0,
      sampled: 0,
      hidden: 0,
      scored: 0,
      discovered: 0,
      calls: 0,
      rateLimited: false,
    };
    const start = this.source.calls;
    try {
      await this.readCharts(result);
      await this.expand(result);
      await this.profile();
      await this.sampleDue(result, start);
    } catch (error) {
      if (!(error instanceof MarketRateLimited)) throw error;
      result.rateLimited = true;
    }
    await this.purge();
    result.calls = this.source.calls - start;
    return result;
  }

  private async readCharts(result: CollectorResult) {
    const now = this.clock();
    for (const sortId of Object.values(MARKET_CHART_SORTS)) {
      const recent = await this.db.marketChartObservation.findFirst({
        where: {
          sortId,
          observedAt: { gt: new Date(now.getTime() - this.chartEveryMs), lte: now },
        },
        select: { id: true },
      });
      if (recent) continue;
      // explore-api is undocumented and may change: a broken chart is skipped, a 429 still stops.
      const snapshot = await this.source.chart(sortId).catch((error: unknown) => {
        if (error instanceof MarketRateLimited) throw error;
        result.chartErrors += 1;
        return null;
      });
      if (!snapshot || snapshot.entries.length === 0) continue;
      await this.saveChart(snapshot, now);
      result.charts += 1;
    }
  }

  private async saveChart(snapshot: ChartSnapshot, now: Date) {
    await this.db.$transaction(async (tx) => {
      for (const entry of snapshot.entries) {
        await tx.marketUniverse.upsert({
          where: { universeId: entry.universeId },
          create: {
            universeId: entry.universeId,
            rootPlaceId: entry.rootPlaceId,
            name: entry.name,
            genre: entry.genre,
            source: this.source.isDemo ? 'demo' : 'chart',
            isDemo: this.source.isDemo,
            tier: 'HOT',
            nextSampleAt: now,
          },
          // A charted game is hot; its counts are refreshed by the next sample.
          update: { tier: 'HOT', hiddenAt: null },
        });
      }
      await tx.marketChartObservation.createMany({
        data: snapshot.entries.map((entry, index) => ({
          id: uuidv7(),
          sortId: snapshot.sortId,
          filters: snapshot.filters,
          rank: index + 1,
          universeId: entry.universeId,
          playerCount: entry.playerCount,
          isSponsored: entry.isSponsored,
          observedAt: now,
        })),
      });
    });
  }

  private async sampleDue(result: CollectorResult, start: number) {
    // Each batch costs up to four calls (games, votes, icons, thumbnails).
    while (this.source.calls - start + 4 <= this.maxCalls) {
      const now = this.clock();
      const due = await this.db.marketUniverse.findMany({
        where: { nextSampleAt: { lte: now }, isDemo: this.source.isDemo },
        orderBy: { nextSampleAt: 'asc' },
        select: SAMPLE_SELECT,
        take: BATCH,
      });
      if (due.length === 0) return;
      await this.sampleBatch(due, now, result);
    }
  }

  /**
   * Samples up to 50 tracked games right away, so a game someone just searched for or pasted
   * has numbers before the next background run. Four Roblox calls at most.
   */
  async sampleNow(universeIds: readonly string[]): Promise<number> {
    const due = await this.db.marketUniverse.findMany({
      where: { universeId: { in: universeIds.slice(0, BATCH) }, isDemo: this.source.isDemo },
      select: SAMPLE_SELECT,
    });
    if (due.length === 0) return 0;
    const result = { sampled: 0, hidden: 0, scored: 0 };
    await this.sampleBatch(due, this.clock(), result);
    return result.sampled;
  }

  private async sampleBatch(
    due: {
      universeId: string;
      iconUrl: string | null;
      thumbnailUrl: string | null;
      sampledAt: Date | null;
      peakPlaying: number | null;
    }[],
    now: Date,
    result: Pick<CollectorResult, 'sampled' | 'hidden' | 'scored'>,
  ) {
    const ids = due.map((u) => u.universeId);
    const games = await this.source.games(ids);
    const votes = await this.source.votes(ids);
    const missingIcons = due.filter((u) => !u.iconUrl && games.has(u.universeId));
    const icons =
      missingIcons.length > 0
        ? await this.source.icons(missingIcons.map((u) => u.universeId))
        : new Map<string, string>();
    const missingThumbs = due.filter((u) => !u.thumbnailUrl && games.has(u.universeId));
    const thumbs =
      missingThumbs.length > 0
        ? await this.source.thumbnails(missingThumbs.map((u) => u.universeId))
        : new Map<string, string>();
    for (const u of due) {
      const stats = games.get(u.universeId);
      if (!stats) {
        // Private or deleted: hidden everywhere, checked again daily in case it comes back.
        await this.db.marketUniverse.update({
          where: { universeId: u.universeId },
          data: { hiddenAt: now, tier: 'DORMANT', nextSampleAt: nextSampleAt(now, 'DORMANT') },
        });
        result.hidden += 1;
        continue;
      }
      if (this.source.history && !u.sampledAt) {
        const past = this.source.history(u.universeId, 56);
        await this.db.marketSample.createMany({
          data: past.map((p) => ({
            universeId: u.universeId,
            sampledAt: p.at,
            playing: p.playing,
          })),
          skipDuplicates: true,
        });
      }
      const vote = votes.get(u.universeId);
      const newPeak = u.peakPlaying === null || stats.playing > u.peakPlaying;
      await this.db.$transaction([
        this.db.marketSample.create({
          data: {
            universeId: u.universeId,
            sampledAt: now,
            playing: stats.playing,
            visits: BigInt(stats.visits),
            favorites: BigInt(stats.favorites),
            ...(vote ? { upVotes: vote.upVotes, downVotes: vote.downVotes } : {}),
          },
        }),
        this.db.marketUniverse.update({
          where: { universeId: u.universeId },
          data: {
            rootPlaceId: stats.rootPlaceId,
            name: stats.name,
            creatorName: stats.creatorName,
            creatorType: stats.creatorType,
            creatorId: stats.creatorId,
            genre: stats.genre,
            subgenre: stats.subgenre,
            maxPlayers: stats.maxPlayers,
            links: socialLinks(stats.description, 'game'),
            description: stats.description?.slice(0, 1000) ?? null,
            ...(u.sampledAt === null ? { firstPlaying: stats.playing } : {}),
            ...(newPeak ? { peakPlaying: stats.playing, peakAt: now } : {}),
            ...(thumbs.get(u.universeId) ? { thumbnailUrl: thumbs.get(u.universeId) } : {}),
            robloxCreatedAt: stats.createdAt,
            robloxUpdatedAt: stats.updatedAt,
            playing: stats.playing,
            visits: BigInt(stats.visits),
            favorites: BigInt(stats.favorites),
            ...(vote ? { upVotes: vote.upVotes, downVotes: vote.downVotes } : {}),
            ...(icons.get(u.universeId) ? { iconUrl: icons.get(u.universeId) } : {}),
            sampledAt: now,
            hiddenAt: null,
          },
        }),
      ]);
      result.sampled += 1;
    }
    const seen = ids.filter((id) => games.has(id));
    const fresh = new Set(due.filter((u) => u.sampledAt === null).map((u) => u.universeId));
    await this.rollup(
      seen.filter((id) => !fresh.has(id)),
      new Date(now.getTime() - DAY_MS),
      now,
    );
    // A first reading may come with history (demo only); roll all of it and take its peak.
    const firsts = seen.filter((id) => fresh.has(id));
    await this.rollup(firsts, new Date(now.getTime() - SAMPLE_RETENTION_DAYS * DAY_MS), now);
    if (this.source.history && firsts.length > 0) {
      await this.db.$executeRaw`
          UPDATE market_universes u SET peak_playing = p.playing, peak_at = p.sampled_at
          FROM (
            SELECT DISTINCT ON (universe_id) universe_id, playing, sampled_at
            FROM market_samples WHERE universe_id IN (${Prisma.join(firsts)})
            ORDER BY universe_id, playing DESC, sampled_at ASC
          ) p
          WHERE p.universe_id = u.universe_id`;
    }
    result.scored += await this.score(seen, now);
  }

  /** Recomputes averages from samples and sets each game's tier and next sample time. */
  async score(universeIds: readonly string[], now: Date): Promise<number> {
    if (universeIds.length === 0) return 0;
    const rows = await this.db.$queryRaw<
      {
        universe_id: string;
        avg7: number | null;
        n7: bigint;
        prior7: number | null;
        np7: bigint;
        avg28: number | null;
        n28: bigint;
        prior28: number | null;
        np28: bigint;
        avg1: number | null;
        n1: bigint;
        prior1: number | null;
        np1: bigint;
        avg30: number | null;
        n30: bigint;
        prior30: number | null;
        np30: bigint;
        daily: number[] | null;
      }[]
    >`
      WITH b AS (
        SELECT universe_id,
               date_bin(${`${BUCKET_HOURS} hours`}::interval, sampled_at, TIMESTAMPTZ '2000-01-01') AS bucket,
               avg(playing)::float8 AS m
        FROM market_samples
        WHERE universe_id IN (${Prisma.join(universeIds)})
          AND sampled_at > ${new Date(now.getTime() - 60 * DAY_MS)}
          AND sampled_at <= ${now}
        GROUP BY 1, 2
      ), d AS (
        SELECT universe_id, date_trunc('day', bucket) AS day, avg(m) AS m
        FROM b WHERE bucket > ${new Date(now.getTime() - 28 * DAY_MS)}
        GROUP BY 1, 2
      )
      SELECT b.universe_id,
        avg(m) FILTER (WHERE bucket > ${new Date(now.getTime() - 7 * DAY_MS)}) AS avg7,
        count(*) FILTER (WHERE bucket > ${new Date(now.getTime() - 7 * DAY_MS)}) AS n7,
        avg(m) FILTER (WHERE bucket > ${new Date(now.getTime() - 14 * DAY_MS)}
                         AND bucket <= ${new Date(now.getTime() - 7 * DAY_MS)}) AS prior7,
        count(*) FILTER (WHERE bucket > ${new Date(now.getTime() - 14 * DAY_MS)}
                           AND bucket <= ${new Date(now.getTime() - 7 * DAY_MS)}) AS np7,
        avg(m) FILTER (WHERE bucket > ${new Date(now.getTime() - 28 * DAY_MS)}) AS avg28,
        count(*) FILTER (WHERE bucket > ${new Date(now.getTime() - 28 * DAY_MS)}) AS n28,
        avg(m) FILTER (WHERE bucket <= ${new Date(now.getTime() - 28 * DAY_MS)}
                         AND bucket > ${new Date(now.getTime() - 56 * DAY_MS)}) AS prior28,
        count(*) FILTER (WHERE bucket <= ${new Date(now.getTime() - 28 * DAY_MS)}
                           AND bucket > ${new Date(now.getTime() - 56 * DAY_MS)}) AS np28,
        avg(m) FILTER (WHERE bucket > ${new Date(now.getTime() - DAY_MS)}) AS avg1,
        count(*) FILTER (WHERE bucket > ${new Date(now.getTime() - DAY_MS)}) AS n1,
        avg(m) FILTER (WHERE bucket > ${new Date(now.getTime() - 2 * DAY_MS)}
                         AND bucket <= ${new Date(now.getTime() - DAY_MS)}) AS prior1,
        count(*) FILTER (WHERE bucket > ${new Date(now.getTime() - 2 * DAY_MS)}
                           AND bucket <= ${new Date(now.getTime() - DAY_MS)}) AS np1,
        avg(m) FILTER (WHERE bucket > ${new Date(now.getTime() - 30 * DAY_MS)}) AS avg30,
        count(*) FILTER (WHERE bucket > ${new Date(now.getTime() - 30 * DAY_MS)}) AS n30,
        avg(m) FILTER (WHERE bucket <= ${new Date(now.getTime() - 30 * DAY_MS)}) AS prior30,
        count(*) FILTER (WHERE bucket <= ${new Date(now.getTime() - 30 * DAY_MS)}) AS np30,
        (SELECT array_agg(d.m ORDER BY d.day) FROM d WHERE d.universe_id = b.universe_id) AS daily
      FROM b GROUP BY b.universe_id`;
    const charted = await this.db.marketChartObservation.findMany({
      where: {
        universeId: { in: [...universeIds] },
        observedAt: { gt: new Date(now.getTime() - DAY_MS) },
        isSponsored: false,
      },
      select: { universeId: true },
      distinct: ['universeId'],
    });
    const inChart = new Set(charted.map((c) => c.universeId));
    const byId = new Map(rows.map((r) => [r.universe_id, r]));
    const current = new Map(
      (
        await this.db.marketUniverse.findMany({
          where: { universeId: { in: [...universeIds] } },
          select: {
            universeId: true,
            firstSeenAt: true,
            visits: true,
            upVotes: true,
            downVotes: true,
            robloxCreatedAt: true,
          },
        })
      ).map((u) => [u.universeId, u]),
    );
    const gains = await this.visitGains(universeIds, now);
    const week = BUCKETS_PER_WEEK;
    for (const id of universeIds) {
      const r = byId.get(id);
      const coverage7 = r ? Math.min(Number(r.n7), Number(r.np7)) / week : 0;
      const enough28 = r && Math.min(Number(r.n28), Number(r.np28)) / (4 * week) >= MIN_COVERAGE;
      const enough1 = r && Math.min(Number(r.n1), Number(r.np1)) >= MIN_DAY_BUCKETS;
      const enough30 =
        r && Math.min(Number(r.n30), Number(r.np30)) / ((30 / 7) * week) >= MIN_COVERAGE;
      const avg7 = r?.avg7 ?? null;
      const u = current.get(id);
      const gain = gains.get(id);
      const tier = tierFor({
        avg7,
        inChartToday: inChart.has(id),
        trackedForDays: (now.getTime() - (u?.firstSeenAt ?? now).getTime()) / DAY_MS,
      });
      const signals = {
        avg1: enough1 ? (r?.avg1 ?? null) : null,
        prior1: enough1 ? (r?.prior1 ?? null) : null,
        avg7,
        prior7: r && Number(r.np7) > 0 ? r.prior7 : null,
        coverage7: Math.min(1, coverage7),
        avg30: enough30 ? (r?.avg30 ?? null) : null,
        prior30: enough30 ? (r?.prior30 ?? null) : null,
        visits: u?.visits === null || u?.visits === undefined ? null : Number(u.visits),
        visitsGain7: gain?.d7 === undefined || gain.d7 === null ? null : Number(gain.d7),
        upVotes: u?.upVotes ?? null,
        downVotes: u?.downVotes ?? null,
        createdAt: u?.robloxCreatedAt ?? null,
      };
      await this.db.marketUniverse.update({
        where: { universeId: id },
        data: {
          avg7,
          prior7: signals.prior7,
          coverage7: signals.coverage7,
          avg1: signals.avg1,
          prior1: signals.prior1,
          avg30: signals.avg30,
          prior30: signals.prior30,
          visitsGain1: gain?.d1 ?? null,
          visitsGain7: gain?.d7 ?? null,
          visitsGain30: gain?.d30 ?? null,
          opportunity: opportunityScore(signals, now)?.score ?? null,
          momentum: momentumOf(signals),
          avg28: enough28 ? (r?.avg28 ?? null) : null,
          prior28: enough28 ? (r?.prior28 ?? null) : null,
          volatility: volatility(r?.daily ?? []),
          scoredAt: now,
          tier,
          nextSampleAt: nextSampleAt(now, tier),
        },
      });
    }
    return universeIds.length;
  }

  /**
   * Visits gained over 1, 7 and 30 days: the latest reading minus the newest reading at or before
   * each cut-off. Null when no reading is old enough, so a gain is never extrapolated.
   */
  private async visitGains(universeIds: readonly string[], now: Date) {
    const rows = await this.db.$queryRaw<
      { universe_id: string; d1: bigint | null; d7: bigint | null; d30: bigint | null }[]
    >`
      WITH latest AS (
        SELECT DISTINCT ON (universe_id) universe_id, visits
        FROM market_samples
        WHERE universe_id IN (${Prisma.join(universeIds)}) AND visits IS NOT NULL
        ORDER BY universe_id, sampled_at DESC
      ), at_cut AS (
        SELECT c.days, s.universe_id, s.visits
        FROM (VALUES (1), (7), (30)) AS c(days)
        CROSS JOIN LATERAL (
          SELECT DISTINCT ON (universe_id) universe_id, visits
          FROM market_samples
          WHERE universe_id IN (${Prisma.join(universeIds)}) AND visits IS NOT NULL
            AND sampled_at <= ${now}::timestamptz - make_interval(days => c.days)
            AND sampled_at > ${now}::timestamptz - make_interval(days => c.days + 2)
          ORDER BY universe_id, sampled_at DESC
        ) s
      )
      SELECT l.universe_id,
        l.visits - max(a.visits) FILTER (WHERE a.days = 1) AS d1,
        l.visits - max(a.visits) FILTER (WHERE a.days = 7) AS d7,
        l.visits - max(a.visits) FILTER (WHERE a.days = 30) AS d30
      FROM latest l LEFT JOIN at_cut a ON a.universe_id = l.universe_id
      GROUP BY l.universe_id, l.visits`;
    const nonNegative = (v: bigint | null) => (v === null || v < 0n ? null : v);
    return new Map(
      rows.map((r) => [
        r.universe_id,
        { d1: nonNegative(r.d1), d7: nonNegative(r.d7), d30: nonNegative(r.d30) },
      ]),
    );
  }

  /** Rolls readings from `from`'s UTC day onward into market_daily, which outlives raw samples. */
  private async rollup(universeIds: readonly string[], from: Date, now: Date) {
    if (universeIds.length === 0) return;
    await this.db.$executeRaw`
      INSERT INTO market_daily (universe_id, day, avg, peak, low, samples, visits)
      SELECT universe_id, (sampled_at AT TIME ZONE 'UTC')::date, avg(playing)::float8,
             max(playing), min(playing), count(*)::int, max(visits)
      FROM market_samples
      WHERE universe_id IN (${Prisma.join(universeIds)})
        AND sampled_at >= (date_trunc('day', ${from}::timestamptz AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
        AND sampled_at <= ${now}
      GROUP BY 1, 2
      ON CONFLICT (universe_id, day) DO UPDATE SET
        avg = EXCLUDED.avg, peak = EXCLUDED.peak, low = EXCLUDED.low,
        samples = EXCLUDED.samples, visits = EXCLUDED.visits`;
  }

  /**
   * Grows the tracked set beyond the charts, one call each per run: Roblox's related games for the
   * best-scoring game not asked about this week, and the other games of one creator.
   */
  private async expand(result: CollectorResult) {
    const now = this.clock();
    const stale = new Date(now.getTime() - EXPAND_EVERY_MS);
    const live = { hiddenAt: null, isDemo: this.source.isDemo, sampledAt: { not: null } };
    const seed = await this.db.marketUniverse.findFirst({
      where: { ...live, OR: [{ relatedAt: null }, { relatedAt: { lt: stale } }] },
      orderBy: [
        { opportunity: { sort: 'desc', nulls: 'last' } },
        { avg7: { sort: 'desc', nulls: 'last' } },
      ],
      select: { universeId: true },
    });
    if (seed) {
      const related = await this.source.related(seed.universeId).catch(this.skipUnlessLimited);
      await this.db.marketUniverse.update({
        where: { universeId: seed.universeId },
        data: { relatedAt: now },
      });
      if (related.length > 0) {
        result.discovered += await this.addTracked(related, 'related', now);
        await this.db.$transaction([
          this.db.marketRelated.deleteMany({ where: { universeId: seed.universeId } }),
          this.db.marketRelated.createMany({
            data: related.slice(0, 24).map((g, i) => ({
              universeId: seed.universeId,
              relatedId: g.universeId,
              rank: i + 1,
              seenAt: now,
            })),
            skipDuplicates: true,
          }),
        ]);
      }
    }
    const creator = await this.db.marketUniverse.findFirst({
      where: {
        ...live,
        creatorId: { not: null },
        creatorType: { in: ['User', 'Group'] },
        OR: [{ creatorListedAt: null }, { creatorListedAt: { lt: stale } }],
      },
      orderBy: { avg7: { sort: 'desc', nulls: 'last' } },
      select: { creatorId: true, creatorType: true },
    });
    if (creator?.creatorId) {
      const type = creator.creatorType === 'Group' ? 'Group' : 'User';
      const games = await this.source
        .creatorGames(type, creator.creatorId)
        .catch(this.skipUnlessLimited);
      await this.db.marketUniverse.updateMany({
        where: { creatorId: creator.creatorId, creatorType: type },
        data: { creatorListedAt: now },
      });
      result.discovered += await this.addTracked(games, 'creator', now);
    }
  }

  /**
   * Game passes and the owning group's member count and links for the most-played games not
   * read this week: two calls per game at most, and a group is read once for all its games.
   */
  private async profile() {
    const now = this.clock();
    const games = await this.db.marketUniverse.findMany({
      where: {
        hiddenAt: null,
        isDemo: this.source.isDemo,
        sampledAt: { not: null },
        OR: [
          { profiledAt: null },
          { profiledAt: { lt: new Date(now.getTime() - EXPAND_EVERY_MS) } },
        ],
      },
      orderBy: [
        { avg7: { sort: 'desc', nulls: 'last' } },
        { playing: { sort: 'desc', nulls: 'last' } },
      ],
      select: { universeId: true, creatorType: true, creatorId: true },
      take: PROFILES_PER_RUN,
    });
    const groupsRead = new Set<string>();
    for (const g of games) {
      const passes = await this.source.passes(g.universeId).catch(this.nullUnlessLimited);
      await this.db.marketUniverse.update({
        where: { universeId: g.universeId },
        data: {
          profiledAt: now,
          ...(passes
            ? {
                passCount: passes.count,
                passMinPrice: passes.prices.length ? Math.min(...passes.prices) : null,
                passMedianPrice: median(passes.prices),
                passMaxPrice: passes.prices.length ? Math.max(...passes.prices) : null,
              }
            : {}),
        },
      });
      if (g.creatorType !== 'Group' || !g.creatorId || groupsRead.has(g.creatorId)) continue;
      groupsRead.add(g.creatorId);
      const group = await this.source.group(g.creatorId).catch(this.nullUnlessLimited);
      if (!group) continue;
      await this.db.marketUniverse.updateMany({
        where: { creatorType: 'Group', creatorId: g.creatorId },
        data: {
          groupMembers: group.memberCount,
          groupLinks: socialLinks(group.description, 'group'),
        },
      });
    }
  }

  private readonly nullUnlessLimited = (error: unknown): null => {
    if (error instanceof MarketRateLimited) throw error;
    return null;
  };

  private readonly skipUnlessLimited = (error: unknown): RelatedGame[] => {
    if (error instanceof MarketRateLimited) throw error;
    return [];
  };

  private async addTracked(games: RelatedGame[], source: string, now: Date): Promise<number> {
    if (games.length === 0) return 0;
    const created = await this.db.marketUniverse.createMany({
      data: games.map((g) => ({
        universeId: g.universeId,
        rootPlaceId: g.rootPlaceId,
        name: g.name,
        source: this.source.isDemo ? 'demo' : source,
        isDemo: this.source.isDemo,
        tier: 'COLD' as const,
        nextSampleAt: now,
      })),
      skipDuplicates: true,
    });
    return created.count;
  }

  private async purge() {
    const now = this.clock().getTime();
    await this.db.marketSample.deleteMany({
      where: { sampledAt: { lt: new Date(now - SAMPLE_RETENTION_DAYS * DAY_MS) } },
    });
    await this.db.marketChartObservation.deleteMany({
      where: { observedAt: { lt: new Date(now - CHART_RETENTION_DAYS * DAY_MS) } },
    });
    await this.db.marketRelated.deleteMany({
      where: { seenAt: { lt: new Date(now - 4 * EXPAND_EVERY_MS) } },
    });
  }
}
