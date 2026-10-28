import { AppError, type MarketRobloxSearchResponse } from '@luaflow/contracts';
import type { DatabaseClient } from '@luaflow/db';
import type { MarketCollector } from './collector.js';
import { cardDto } from './discovery.service.js';
import type { MarketService } from './market.service.js';
import { MarketRateLimited, type MarketSource } from './source.js';

/** Roblox errors become safe messages; the cause stays out of the response. */
function robloxError(error: unknown): never {
  if (error instanceof AppError) throw error;
  if (error instanceof MarketRateLimited) {
    throw new AppError('rate_limited', 'Roblox asked us to slow down. Try again in a minute.');
  }
  throw new AppError('provider_unavailable', 'Roblox did not answer. Try again shortly.');
}

const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 300;
/** Roblox searches per minute across the whole API, so people searching never flood Roblox. */
const SEARCHES_PER_MINUTE = 20;

/**
 * Finds games Market does not track yet: Roblox's own search for a word, or a pasted game link.
 * Every game found joins the tracked set and is sampled at once, so it opens with real numbers
 * and is collected from then on.
 */
export class MarketLookupService {
  private readonly clock: () => Date;
  private readonly cache = new Map<string, { at: number; ids: string[] }>();
  private recent: number[] = [];

  constructor(
    private readonly db: DatabaseClient,
    private readonly source: MarketSource | null,
    private readonly market: MarketService,
    private readonly collector: MarketCollector | null,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  private live() {
    if (!this.source || !this.collector) {
      throw new AppError('provider_unavailable', 'Market is not collecting on this server yet.');
    }
    return { source: this.source, collector: this.collector };
  }

  async search(query: string): Promise<MarketRobloxSearchResponse> {
    const { source, collector } = this.live();
    const now = this.clock();
    const key = query.trim().toLowerCase().replace(/\s+/g, ' ');
    let ids = this.cache.get(key);
    if (!ids || now.getTime() - ids.at > CACHE_MS) {
      this.recent = this.recent.filter((t) => now.getTime() - t < 60_000);
      if (this.recent.length >= SEARCHES_PER_MINUTE) {
        throw new AppError('rate_limited', 'Roblox search is busy. Try again in a minute.');
      }
      this.recent.push(now.getTime());
      const found = await source.search(key).catch(robloxError);
      await this.db.marketUniverse.createMany({
        data: found.map((g) => ({
          universeId: g.universeId,
          rootPlaceId: g.rootPlaceId,
          name: g.name,
          source: source.isDemo ? 'demo' : 'search',
          isDemo: source.isDemo,
          tier: 'COLD' as const,
          nextSampleAt: now,
        })),
        skipDuplicates: true,
      });
      ids = { at: now.getTime(), ids: found.map((g) => g.universeId) };
      if (this.cache.size >= CACHE_MAX) this.cache.clear();
      this.cache.set(key, ids);
    }
    const rows = await this.db.marketUniverse.findMany({
      where: { universeId: { in: ids.ids }, isDemo: source.isDemo },
    });
    const unsampled = rows.filter((r) => r.sampledAt === null).map((r) => r.universeId);
    if (unsampled.length > 0) await collector.sampleNow(unsampled).catch(robloxError);
    const fresh =
      unsampled.length > 0
        ? await this.db.marketUniverse.findMany({
            where: { universeId: { in: ids.ids }, isDemo: source.isDemo },
          })
        : rows;
    const byId = new Map(fresh.map((r) => [r.universeId, r]));
    return {
      games: ids.ids.flatMap((id) => {
        const r = byId.get(id);
        return r && r.hiddenAt === null && r.sampledAt !== null ? [cardDto(r, now)] : [];
      }),
      isDemo: source.isDemo,
    };
  }

  /** A pasted roblox.com game link or place id: tracked, sampled, and its universe returned. */
  async open(link: string): Promise<{ universeId: string }> {
    const { collector } = this.live();
    const found = await this.market.track(link).catch(robloxError);
    const row = await this.db.marketUniverse.findUnique({
      where: { universeId: found.universeId },
      select: { sampledAt: true },
    });
    if (!row?.sampledAt) await collector.sampleNow([found.universeId]).catch(robloxError);
    return found;
  }
}
