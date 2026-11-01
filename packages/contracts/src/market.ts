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
  /** Last 24 hours against the 24 before. */
  change1: z.number().nullable(),
  /** What a rising list ranked this game on: the week (7d) or, until weeks exist, the day (24h). */
  basis: z.enum(['7d', '24h']).nullable(),
  /** Up to 3 theme tags from the name and description. */
  tags: z.array(z.string()),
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

export const GrowthBasisSchema = z.enum(['7d', '24h']);
export const TrendStageSchema = z.enum(['emerging', 'growing', 'peaking', 'dying']);
export type TrendStage = z.infer<typeof TrendStageSchema>;

/** A game on a trend card: the game plus its last 7 daily averages and "spotted early". */
export const MarketTrendGameSchema = MarketGameSchema.extend({
  spark: z.array(z.number().nonnegative()),
  foundEarly: z.boolean(),
});
export type MarketTrendGameDto = z.infer<typeof MarketTrendGameSchema>;

/** "Rising in <theme>": a theme with enough rising games, and its best few. */
export const MarketRisingThemeSchema = z.object({
  theme: z.string(),
  basis: GrowthBasisSchema,
  /** Change of the theme's summed average players on `basis`. */
  change: z.number().nullable(),
  /** Rising games carrying the tag. */
  games: Count,
  /** Summed average players of those games. */
  players: z.number().nonnegative(),
  top: z.array(MarketTrendGameSchema),
});
export type MarketRisingThemeDto = z.infer<typeof MarketRisingThemeSchema>;

/** The fixed components a trend card can be drawn with; the AI only picks one. */
export const TREND_CARD_LAYOUTS = ['spark', 'bars', 'games', 'stat'] as const;
export const TrendCardLayoutSchema = z.enum(TREND_CARD_LAYOUTS);

/**
 * One AI trend card. The title and "what and why" are model-written text (data, shown as plain
 * text); the layout is one of TREND_CARD_LAYOUTS; everything else was computed in code.
 */
export const MarketTrendCardSchema = z.object({
  theme: z.string().max(60),
  title: z.string().max(120),
  summary: z.string().max(400),
  layout: TrendCardLayoutSchema,
  stage: TrendStageSchema,
  /** First day of the theme's current rise (UTC date). */
  since: z.iso.date(),
  basis: GrowthBasisSchema,
  change: z.number().nullable(),
  games: Count,
  players: z.number().nonnegative(),
  /** Daily summed average players, oldest first, for the chart layouts. */
  series: z.array(z.number().nonnegative()).max(31),
  examples: z
    .array(z.object({ universeId: z.string(), name: z.string(), iconUrl: z.url().nullable() }))
    .max(5),
});
export type MarketTrendCardDto = z.infer<typeof MarketTrendCardSchema>;

/** Deterministic insights from stored real observations; demo rows are never included. */
export const MarketTrendInsightsSchema = z.object({
  observedAt: z.iso.datetime().nullable(),
  tracked: Count,
  freshGames: Count,
  top: z.array(MarketGameSchema),
  /** Rising games outside the mega games, best opportunity first. */
  rising: z.array(MarketTrendGameSchema),
  /** 24h means "early": not a comparable week yet, so today is compared with yesterday. */
  risingBasis: GrowthBasisSchema,
  /** Days until weekly comparisons are possible; null once they are. */
  weeklyInDays: z.number().int().nonnegative().nullable(),
  /** With basis 24h, avg7 and change7 hold the last day's average and its change. */
  genres: z.array(MarketGenreSchema.extend({ basis: GrowthBasisSchema })),
  themes: z.array(MarketRisingThemeSchema),
  /** Today's AI trend cards (the latest stored day), the same for everyone. */
  brief: z
    .object({ day: z.iso.date(), model: z.string(), cards: z.array(MarketTrendCardSchema) })
    .nullable(),
  /** Earlier days, newest first, so trends can be compared day to day. */
  history: z.array(
    z.object({
      day: z.iso.date(),
      themes: z.array(
        z.object({ theme: z.string(), stage: TrendStageSchema, change: z.number().nullable() }),
      ),
    }),
  ),
});
export type MarketTrendInsights = z.infer<typeof MarketTrendInsightsSchema>;
