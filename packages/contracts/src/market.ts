import { z } from 'zod';
import { UniverseIdSchema } from './projects.js';

/**
 * Market: public numbers for tracked Roblox experiences that are not the studio's own. Read from
 * Roblox's public game endpoints and charts (docs/research/MARKET_DATA_SOURCES.md). Nothing here
 * comes from any studio's private analytics, and nothing is revenue.
 */
export const MARKET_LISTS = [
  'rising',
  'small-rising',
  'monthly',
  'playing',
  'new',
  'studios',
  'screen',
  'chart-trending',
  'chart-up-and-coming',
  'chart-top-earning',
  'chart-top-playing',
] as const;
export const MarketListSchema = z.enum(MARKET_LISTS);
export type MarketList = z.infer<typeof MarketListSchema>;

/** The Roblox chart behind each chart list, as explore-api names it. */
export const MARKET_CHART_SORTS = {
  'chart-trending': 'top-trending',
  'chart-up-and-coming': 'up-and-coming',
  'chart-top-earning': 'top-earning',
  'chart-top-playing': 'top-playing-now',
} as const satisfies Partial<Record<MarketList, string>>;

export const MarketQuerySchema = z
  .object({
    list: MarketListSchema.default('rising'),
    genre: z.string().trim().min(1).max(60).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type MarketQuery = z.infer<typeof MarketQuerySchema>;

export const MarketGameParamsSchema = z.object({ universeId: UniverseIdSchema }).strict();

const Count = z.number().int().nonnegative();

export const MarketGameSchema = z.object({
  universeId: z.string(),
  rootPlaceId: z.string(),
  name: z.string(),
  url: z.url(),
  creatorName: z.string().nullable(),
  creatorType: z.enum(['User', 'Group']).nullable(),
  genre: z.string().nullable(),
  iconUrl: z.url().nullable(),
  /** Players in the game at the last sample. */
  playing: Count.nullable(),
  visits: Count.nullable(),
  favorites: Count.nullable(),
  likeRatio: z.number().min(0).max(1).nullable(),
  /** Average players over the last 7 days and the 7 before, from our own samples. */
  avg7: z.number().nonnegative().nullable(),
  prior7: z.number().nonnegative().nullable(),
  /** Plain percent change of avg7 against prior7. */
  change7: z.number().nullable(),
  avg28: z.number().nonnegative().nullable(),
  change28: z.number().nullable(),
  /** Coefficient of variation of daily averages over 28 days: lower is steadier. */
  volatility: z.number().nonnegative().nullable(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
  sampledAt: z.iso.datetime().nullable(),
  /** Rank in the Roblox chart for this list (chart lists only), with the filters it was seen under. */
  chartRank: z.number().int().positive().nullable(),
  /** True when the game was updated in the last 7 days, so growth may come from the update. */
  updateDriven: z.boolean(),
});
export type MarketGameDto = z.infer<typeof MarketGameSchema>;

export const MarketStudioSchema = z.object({
  name: z.string(),
  type: z.enum(['User', 'Group']).nullable(),
  games: Count,
  avg7: z.number().nonnegative(),
  change7: z.number().nullable(),
  topGame: z.string(),
});
export type MarketStudioDto = z.infer<typeof MarketStudioSchema>;

export const MarketGenreSchema = z.object({
  genre: z.string(),
  games: Count,
  avg7: z.number().nonnegative(),
  change7: z.number().nullable(),
});
export type MarketGenreDto = z.infer<typeof MarketGenreSchema>;

export const MarketResponseSchema = z.object({
  list: MarketListSchema,
  games: z.array(MarketGameSchema),
  studios: z.array(MarketStudioSchema),
  genres: z.array(MarketGenreSchema),
  /** Experiences we track, so the page never implies "all of Roblox". */
  tracked: Count,
  /** Filters the Roblox chart was read with, e.g. "device=computer,country=all". */
  chartFilters: z.string().nullable(),
  observedAt: z.iso.datetime().nullable(),
  /** True for the labelled local-development sample; never in production. */
  isDemo: z.boolean(),
  /** False when the collector is off on this server: the lists are empty for that reason. */
  collecting: z.boolean(),
});
export type MarketResponse = z.infer<typeof MarketResponseSchema>;

export const MarketGameDetailSchema = z.object({
  game: MarketGameSchema,
  /** Daily average players, oldest first, up to 90 days. */
  daily: z.array(z.object({ day: z.iso.date(), avg: z.number().nonnegative(), peak: Count })),
  charts: z.array(
    z.object({
      sortId: z.string(),
      filters: z.string(),
      rank: z.number().int().positive(),
      observedAt: z.iso.datetime(),
    }),
  ),
  isDemo: z.boolean(),
});
export type MarketGameDetailDto = z.infer<typeof MarketGameDetailSchema>;

export const TrackMarketGameRequestSchema = z
  .object({
    /** A roblox.com game link or a place id. */
    link: z.string().trim().min(1).max(300),
  })
  .strict();
export type TrackMarketGameRequest = z.infer<typeof TrackMarketGameRequestSchema>;

/** Deterministic insights from stored real observations; demo rows are never included. */
export const MarketTrendInsightsSchema = z.object({
  observedAt: z.iso.datetime().nullable(),
  tracked: Count,
  freshGames: Count,
  top: z.array(MarketGameSchema),
  rising: z.array(MarketGameSchema),
  genres: z.array(MarketGenreSchema),
});
export type MarketTrendInsights = z.infer<typeof MarketTrendInsightsSchema>;
