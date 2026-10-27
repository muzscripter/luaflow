import { Prisma, type DatabaseClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { MARKET_CHART_SORTS } from '@luaflow/contracts';
import {
  BUCKET_HOURS,
  BUCKETS_PER_WEEK,
  MIN_COVERAGE,
  nextSampleAt,
  tierFor,
  volatility,
} from './scoring.js';
import { MarketRateLimited, type ChartSnapshot, type MarketSource } from './source.js';

const DAY_MS = 86_400_000;
const CHART_EVERY_MS = 30 * 60_000;
const BATCH = 50;
/** Raw samples older than this are deleted; detail pages show at most 90 days. */
const SAMPLE_RETENTION_DAYS = 120;
const CHART_RETENTION_DAYS = 90;

export interface CollectorResult {
  charts: number;
  chartErrors: number;
  sampled: number;
  hidden: number;
  scored: number;
  calls: number;
  rateLimited: boolean;
}

/**
 * Keeps Market's numbers current, run by the worker every few minutes:
 * 1. reads Roblox's charts every 30 minutes; every game seen joins the tracked set,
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
      calls: 0,
      rateLimited: false,
    };
    const start = this.source.calls;
    try {
      await this.readCharts(result);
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
    // Each batch costs up to three calls (games, votes, icons).
    while (this.source.calls - start + 3 <= this.maxCalls) {
      const now = this.clock();
      const due = await this.db.marketUniverse.findMany({
        where: { nextSampleAt: { lte: now }, isDemo: this.source.isDemo },
        orderBy: { nextSampleAt: 'asc' },
        select: { universeId: true, iconUrl: true, sampledAt: true },
        take: BATCH,
      });
      if (due.length === 0) return;
      const ids = due.map((u) => u.universeId);
      const games = await this.source.games(ids);
      const votes = await this.source.votes(ids);
      const missingIcons = due.filter((u) => !u.iconUrl && games.has(u.universeId));
      const icons =
        missingIcons.length > 0
          ? await this.source.icons(missingIcons.map((u) => u.universeId))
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
        await this.db.$transaction([
          this.db.marketSample.create({
            data: {
              universeId: u.universeId,
              sampledAt: now,
              playing: stats.playing,
              visits: BigInt(stats.visits),
            },
          }),
          this.db.marketUniverse.update({
            where: { universeId: u.universeId },
            data: {
              rootPlaceId: stats.rootPlaceId,
              name: stats.name,
              creatorName: stats.creatorName,
              creatorType: stats.creatorType,
              genre: stats.genre,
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
      result.scored += await this.score(
        ids.filter((id) => games.has(id)),
        now,
      );
    }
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
        daily: number[] | null;
      }[]
    >`
      WITH b AS (
        SELECT universe_id,
               date_bin(${`${BUCKET_HOURS} hours`}::interval, sampled_at, TIMESTAMPTZ '2000-01-01') AS bucket,
               avg(playing)::float8 AS m
        FROM market_samples
        WHERE universe_id IN (${Prisma.join(universeIds)})
          AND sampled_at > ${new Date(now.getTime() - 56 * DAY_MS)}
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
        avg(m) FILTER (WHERE bucket <= ${new Date(now.getTime() - 28 * DAY_MS)}) AS prior28,
        count(*) FILTER (WHERE bucket <= ${new Date(now.getTime() - 28 * DAY_MS)}) AS np28,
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
    const firstSeen = new Map(
      (
        await this.db.marketUniverse.findMany({
          where: { universeId: { in: [...universeIds] } },
          select: { universeId: true, firstSeenAt: true },
        })
      ).map((u) => [u.universeId, u.firstSeenAt]),
    );
    const week = BUCKETS_PER_WEEK;
    for (const id of universeIds) {
      const r = byId.get(id);
      const coverage7 = r ? Math.min(Number(r.n7), Number(r.np7)) / week : 0;
      const enough28 = r && Math.min(Number(r.n28), Number(r.np28)) / (4 * week) >= MIN_COVERAGE;
      const avg7 = r?.avg7 ?? null;
      const tier = tierFor({
        avg7,
        inChartToday: inChart.has(id),
        trackedForDays: (now.getTime() - (firstSeen.get(id) ?? now).getTime()) / DAY_MS,
      });
      await this.db.marketUniverse.update({
        where: { universeId: id },
        data: {
          avg7,
          prior7: r && Number(r.np7) > 0 ? r.prior7 : null,
          coverage7: Math.min(1, coverage7),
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

  private async purge() {
    const now = this.clock().getTime();
    await this.db.marketSample.deleteMany({
      where: { sampledAt: { lt: new Date(now - SAMPLE_RETENTION_DAYS * DAY_MS) } },
    });
    await this.db.marketChartObservation.deleteMany({
      where: { observedAt: { lt: new Date(now - CHART_RETENTION_DAYS * DAY_MS) } },
    });
  }
}
