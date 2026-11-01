import { z } from 'zod';
import { IdSchema } from './common.js';
import { MarketGameSchema } from './market.js';
import { UniverseIdSchema } from './projects.js';

/**
 * Market discovery: the finder, discovery sections, opportunities, game intelligence, compare,
 * studios and each member's saved games. Every number comes from shipLua's own stored readings of
 * Roblox's public endpoints; anything without enough readings is null, never estimated.
 */

export const MARKET_WINDOWS = ['24h', '7d', '30d'] as const;
export const MarketWindowSchema = z.enum(MARKET_WINDOWS);
export type MarketWindow = z.infer<typeof MarketWindowSchema>;

export const MARKET_SORTS = [
  'trending',
  'growth',
  'gain',
  'drop',
  'popularity',
  'visits',
  'visits-gain',
  'engagement',
  'newest',
  'discovered',
  'opportunity',
] as const;
export const MarketSortSchema = z.enum(MARKET_SORTS);
export type MarketSort = z.infer<typeof MarketSortSchema>;

export const MARKET_MOMENTUM = [
  'breakout',
  'accelerating',
  'emerging',
  'declining',
  'established',
  'steady',
] as const;
export const MarketMomentumSchema = z.enum(MARKET_MOMENTUM);
export type MarketMomentum = z.infer<typeof MarketMomentumSchema>;

const optNumber = (min: number, max: number) => z.coerce.number().min(min).max(max).optional();
const optDate = z.iso.date().optional();
const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1')
  .optional();

/** Every finder filter works with every other one; all are optional. Percentages are 0-100. */
export const MarketFinderQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional(),
    genre: z.string().trim().min(1).max(60).optional(),
    subgenre: z.string().trim().min(1).max(60).optional(),
    /** A stored theme tag (themes.ts), e.g. "biking". */
    tag: z.string().trim().min(1).max(60).optional(),
    creator: z.string().trim().min(1).max(100).optional(),
    momentum: z
      .string()
      .trim()
      .max(120)
      .transform((v) => v.split(',').filter(Boolean))
      .pipe(z.array(MarketMomentumSchema).max(6))
      .optional(),
    minPlaying: optNumber(0, 10_000_000),
    maxPlaying: optNumber(0, 10_000_000),
    /** Minimum and maximum player growth in percent over each window. */
    minGrowth24h: optNumber(-100, 100_000),
    maxGrowth24h: optNumber(-100, 100_000),
    minGrowth7d: optNumber(-100, 100_000),
    maxGrowth7d: optNumber(-100, 100_000),
    minGrowth30d: optNumber(-100, 100_000),
    maxGrowth30d: optNumber(-100, 100_000),
    minVisits: optNumber(0, 1e15),
    maxVisits: optNumber(0, 1e15),
    /** Visits gained in the last 7 days, in percent of the visits a week ago. */
    minVisitGrowth7d: optNumber(0, 100_000),
    minLikes: optNumber(0, 1e12),
    maxDislikes: optNumber(0, 1e12),
    minLikeRatio: optNumber(0, 100),
    maxLikeRatio: optNumber(0, 100),
    createdAfter: optDate,
    createdBefore: optDate,
    discoveredAfter: optDate,
    discoveredBefore: optDate,
    /** Players now as a percent of the highest count we have read. */
    minPeakShare: optNumber(0, 100),
    maxPeakShare: optNumber(0, 100),
    minOpportunity: optNumber(0, 100),
    foundEarly: bool,
    sort: MarketSortSchema.default('trending'),
    window: MarketWindowSchema.default('7d'),
    order: z.enum(['desc', 'asc']).default('desc'),
    page: z.coerce.number().int().min(1).max(500).default(1),
    pageSize: z.coerce.number().int().min(1).max(60).default(24),
  })
  .strict();
export type MarketFinderQuery = z.infer<typeof MarketFinderQuerySchema>;
export type MarketFinderInput = z.input<typeof MarketFinderQuerySchema>;

/** A game card: the base game plus discovery fields. */
export const MarketCardSchema = MarketGameSchema.extend({
  creatorId: z.string().nullable(),
  subgenre: z.string().nullable(),
  thumbnailUrl: z.url().nullable(),
  maxPlayers: z.number().int().positive().nullable(),
  upVotes: z.number().int().nonnegative().nullable(),
  downVotes: z.number().int().nonnegative().nullable(),
  avg1: z.number().nonnegative().nullable(),
  change1: z.number().nullable(),
  avg30: z.number().nonnegative().nullable(),
  change30: z.number().nullable(),
  visitsGain1: z.number().nonnegative().nullable(),
  visitsGain7: z.number().nonnegative().nullable(),
  visitsGain30: z.number().nonnegative().nullable(),
  /** Highest count we have read, and when; not an all-time Roblox record. */
  peakPlaying: z.number().int().nonnegative().nullable(),
  peakAt: z.iso.datetime().nullable(),
  firstSeenAt: z.iso.datetime(),
  firstPlaying: z.number().int().nonnegative().nullable(),
  opportunity: z.number().min(0).max(100).nullable(),
  momentum: MarketMomentumSchema.nullable(),
  /** Backed by our first reading: small then, much bigger now. */
  foundEarly: z.boolean(),
  /** The strongest stored fact behind the card's place in a list; null without one. */
  why: z.string().nullable(),
});
export type MarketCardDto = z.infer<typeof MarketCardSchema>;

/** How often the worker reads Roblox, so pages can say when the next check comes. */
export const MarketCadenceSchema = z.object({
  /** Minutes between collector runs. */
  tickMinutes: z.number().int().positive(),
  /** Minutes between readings of a game on Roblox's charts or with 1,000+ players. */
  hotMinutes: z.number().int().positive(),
  /** Minutes between readings of a quiet game. */
  coldMinutes: z.number().int().positive(),
});
export type MarketCadenceDto = z.infer<typeof MarketCadenceSchema>;

export const MarketFinderResponseSchema = z.object({
  games: z.array(MarketCardSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  tracked: z.number().int().nonnegative(),
  observedAt: z.iso.datetime().nullable(),
  isDemo: z.boolean(),
  collecting: z.boolean(),
  cadence: MarketCadenceSchema,
});
export type MarketFinderResponse = z.infer<typeof MarketFinderResponseSchema>;

/** Discovery sections; each is a finder preset, so "See all" opens the finder with it. */
export const MARKET_SECTIONS = [
  'found-early',
  'trending',
  'fastest',
  'rising',
  'recent',
  'popular',
  'gainers',
  'visit-gainers',
  'drops',
  'gems',
] as const;
export const MarketSectionSchema = z.enum(MARKET_SECTIONS);
export type MarketSection = z.infer<typeof MarketSectionSchema>;

export const MARKET_SECTION_PRESETS: Record<MarketSection, Partial<MarketFinderInput>> = {
  'found-early': { foundEarly: 'true', sort: 'growth' },
  trending: { sort: 'trending', minPlaying: 20 },
  fastest: { sort: 'growth', minPlaying: 100 },
  rising: { momentum: 'emerging,accelerating,breakout', sort: 'opportunity' },
  recent: { sort: 'discovered', minPlaying: 1 },
  popular: { sort: 'popularity' },
  gainers: { sort: 'gain' },
  'visit-gainers': { sort: 'visits-gain', minPlaying: 20 },
  drops: { sort: 'drop' },
  gems: { minLikeRatio: 88, minLikes: 200, minPlaying: 20, maxPlaying: 2000, sort: 'engagement' },
};

export const MarketDiscoverQuerySchema = z
  .object({
    window: MarketWindowSchema.default('7d'),
    genre: z.string().trim().min(1).max(60).optional(),
  })
  .strict();
export type MarketDiscoverQuery = z.infer<typeof MarketDiscoverQuerySchema>;

export const MarketDiscoverResponseSchema = z.object({
  sections: z.array(
    z.object({
      key: MarketSectionSchema,
      games: z.array(MarketCardSchema),
      total: z.number(),
      /** Set when our own history is still thin and the row is filled from Roblox's chart. */
      fallback: z.enum(['roblox-trending', 'roblox-up-and-coming']).nullable(),
    }),
  ),
  tracked: z.number().int().nonnegative(),
  /** Games with a comparable week of readings, so growth lists are honest about coverage. */
  scored: z.number().int().nonnegative(),
  observedAt: z.iso.datetime().nullable(),
  isDemo: z.boolean(),
  collecting: z.boolean(),
  cadence: MarketCadenceSchema,
});
export type MarketDiscoverResponse = z.infer<typeof MarketDiscoverResponseSchema>;

export const MarketFacetsSchema = z.object({
  genres: z.array(z.object({ name: z.string(), games: z.number().int() })),
  subgenres: z.array(
    z.object({ name: z.string(), genre: z.string().nullable(), games: z.number().int() }),
  ),
});
export type MarketFacetsDto = z.infer<typeof MarketFacetsSchema>;

export const MarketScorePartSchema = z.object({
  key: z.enum(['growth', 'acceleration', 'headroom', 'freshness', 'engagement', 'visits']),
  value: z.number().min(0).max(1),
  weight: z.number(),
});

/** One plain sentence on why a game was surfaced, with the numbers behind it. */
export const MarketReasonSchema = z.object({
  tone: z.enum(['up', 'down', 'neutral']),
  text: z.string(),
});
export type MarketReasonDto = z.infer<typeof MarketReasonSchema>;

export const MARKET_OPPORTUNITY_KINDS = [
  'all',
  'found-early',
  'emerging',
  'accelerating',
  'breakout',
  'declining',
] as const;
export const MarketOpportunityKindSchema = z.enum(MARKET_OPPORTUNITY_KINDS);
export type MarketOpportunityKind = z.infer<typeof MarketOpportunityKindSchema>;

export const MarketOpportunitiesQuerySchema = z
  .object({
    kind: MarketOpportunityKindSchema.default('all'),
    genre: z.string().trim().min(1).max(60).optional(),
    maxPlaying: z.coerce.number().int().min(0).max(10_000_000).optional(),
    page: z.coerce.number().int().min(1).max(200).default(1),
  })
  .strict();
export type MarketOpportunitiesQuery = z.infer<typeof MarketOpportunitiesQuerySchema>;

export const MarketDailyPointSchema = z.object({
  day: z.iso.date(),
  avg: z.number().nonnegative(),
  peak: z.number().int().nonnegative(),
  low: z.number().int().nonnegative(),
});
export type MarketDailyPoint = z.infer<typeof MarketDailyPointSchema>;

export const MarketOpportunityCardSchema = z.object({
  game: MarketCardSchema,
  parts: z.array(MarketScorePartSchema),
  confidence: z.number().min(0).max(1).nullable(),
  reasons: z.array(MarketReasonSchema),
  /** Daily average players, last 30 days we have. */
  daily: z.array(MarketDailyPointSchema),
  /** Days from our first reading to the highest one; null when we lack the record. */
  daysToPeak: z.number().nonnegative().nullable(),
  /** What the score compares: a week against the week before, or one day until a week exists. */
  basis: z.enum(['7d', '24h']).nullable(),
});
export type MarketOpportunityCardDto = z.infer<typeof MarketOpportunityCardSchema>;

/**
 * Locked teaser: non-identifying only. No universe id, name, scores, reasons or daily series —
 * those must not leave the server for plans that have not unlocked them.
 */
export const MarketLockedOpportunityTeaserSchema = z.object({
  /** Opaque slot index on this page; not a Roblox id. */
  slot: z.number().int().nonnegative(),
  genre: z.string().nullable(),
  locked: z.literal(true),
});
export type MarketLockedOpportunityTeaser = z.infer<typeof MarketLockedOpportunityTeaserSchema>;

export const MARKET_UNLOCK_FEATURES = [
  'market.opportunities',
  'market.intel.full',
  'market.compare',
  'market.finder.advanced',
] as const;
export const MarketUnlockFeatureSchema = z.enum(MARKET_UNLOCK_FEATURES);
export type MarketUnlockFeature = z.infer<typeof MarketUnlockFeatureSchema>;
export const MarketUnlockQuerySchema = z.object({ feature: MarketUnlockFeatureSchema }).strict();
export type MarketUnlockQuery = z.infer<typeof MarketUnlockQuerySchema>;

export const MarketUnlockSchema = z.object({
  feature: MarketUnlockFeatureSchema,
  title: z.string(),
  body: z.string(),
  unlocksOnPlan: z.enum(['FREE', 'CREATOR', 'STUDIO', 'STUDIO_PRO']).nullable(),
  unlocksOnPlanName: z.string().nullable(),
  demoAvailable: z.boolean(),
  cta: z.object({
    label: z.string(),
    href: z.enum(['billing', 'demo', 'signup']),
  }),
});
export type MarketUnlockDto = z.infer<typeof MarketUnlockSchema>;

export const MarketOpportunitiesResponseSchema = z.object({
  cards: z.array(MarketOpportunityCardSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  counts: z.record(MarketOpportunityKindSchema, z.number().int().nonnegative()),
  isDemo: z.boolean(),
  collecting: z.boolean(),
  observedAt: z.iso.datetime().nullable(),
  cadence: MarketCadenceSchema,
  /** Set when the member's plan shows only the top opportunities. */
  locked: z
    .object({
      visible: z.number().int().nonnegative(),
      hidden: z.number().int().nonnegative(),
      /** Redacted teasers only — never full cards. */
      previews: z.array(MarketLockedOpportunityTeaserSchema),
      unlock: MarketUnlockSchema,
    })
    .nullable()
    .optional(),
});
export type MarketOpportunitiesResponse = z.infer<typeof MarketOpportunitiesResponseSchema>;

export const MarketMilestoneSchema = z.object({
  at: z.iso.datetime(),
  kind: z.enum(['discovered', 'peak', 'threshold', 'chart', 'created', 'updated']),
  text: z.string(),
});

export const MARKET_LINK_KINDS = [
  'discord',
  'x',
  'youtube',
  'tiktok',
  'twitch',
  'guilded',
  'instagram',
] as const;
export const MarketSocialLinkSchema = z.object({
  kind: z.enum(MARKET_LINK_KINDS),
  url: z.url(),
  /** Where we found it: the game's or the owning group's public description. */
  from: z.enum(['game', 'group']),
});
export type MarketSocialLink = z.infer<typeof MarketSocialLinkSchema>;

/**
 * Public contact routes and honest estimates for one game. Estimates are derived from our own
 * readings and say how; nothing here is Roblox's private revenue or retention data.
 */
export const MarketProfileSchema = z.object({
  robloxUrl: z.url(),
  /** The owning group's page (where Roblox shows its social links), or the creator profile. */
  communityUrl: z.url().nullable(),
  communityMembers: z.number().int().nonnegative().nullable(),
  links: z.array(MarketSocialLinkSchema),
  passes: z
    .object({
      count: z.number().int().nonnegative(),
      minPrice: z.number().int().nullable(),
      medianPrice: z.number().int().nullable(),
      maxPrice: z.number().int().nullable(),
    })
    .nullable(),
  profiledAt: z.iso.datetime().nullable(),
  estimates: z.object({
    /** Average minutes per visit: concurrent players x 1440 / visits per day (Little's law). */
    visitMinutes: z.number().nullable(),
    visitBasis: z.enum(['7d', '24h']).nullable(),
    visitsPerDay: z.number().nullable(),
    favoritesPer1kVisits: z.number().nullable(),
    /** Best rank on Roblox's Top Earning chart in the last 7 days, a real revenue signal. */
    topEarningRank: z.number().int().positive().nullable(),
  }),
});
export type MarketProfileDto = z.infer<typeof MarketProfileSchema>;

export const MarketThemeSchema = z.object({
  /** Lower-case word from game names ("bike") or a Roblox subgenre ("Obby"). */
  theme: z.string(),
  /** tag: a stored theme tag; word: a word from names (before tags exist); subgenre: Roblox's. */
  kind: z.enum(['tag', 'word', 'subgenre']),
  games: z.number().int().positive(),
  /** Games with a comparable week of readings, and their combined change. */
  scored: z.number().int().nonnegative(),
  change7: z.number().nullable(),
  avg7: z.number(),
  /** How many of them are on Roblox's Trending or Up-and-coming charts right now. */
  onCharts: z.number().int().nonnegative(),
  top: z.array(
    z.object({ universeId: z.string(), name: z.string(), iconUrl: z.string().nullable() }),
  ),
});
export type MarketThemeDto = z.infer<typeof MarketThemeSchema>;
export const MarketThemesResponseSchema = z.object({
  themes: z.array(MarketThemeSchema),
  isDemo: z.boolean(),
});
export type MarketThemesResponse = z.infer<typeof MarketThemesResponseSchema>;

export const MarketIntelSchema = z.object({
  game: MarketCardSchema,
  /** Hourly averages for the last 7 days, from raw readings. */
  hourly: z.array(z.object({ at: z.iso.datetime(), avg: z.number(), peak: z.number().int() })),
  /** Every day we have, from the long-lived daily rollup. */
  daily: z.array(MarketDailyPointSchema),
  milestones: z.array(MarketMilestoneSchema),
  parts: z.array(MarketScorePartSchema),
  confidence: z.number().min(0).max(1).nullable(),
  reasons: z.array(MarketReasonSchema),
  similar: z.array(MarketCardSchema),
  /** "related": Roblox's own related list; "genre": same subgenre or genre in our data. */
  similarSource: z.enum(['related', 'genre', 'none']),
  charts: z.array(
    z.object({
      sortId: z.string(),
      filters: z.string(),
      rank: z.number().int().positive(),
      observedAt: z.iso.datetime(),
    }),
  ),
  profile: MarketProfileSchema,
  isDemo: z.boolean(),
  /** True when full intel fields were stripped for the member's plan. */
  locked: z
    .object({
      depth: z.literal('summary'),
      unlock: MarketUnlockSchema,
    })
    .nullable()
    .optional(),
});
export type MarketIntelDto = z.infer<typeof MarketIntelSchema>;

export const MarketCompareQuerySchema = z
  .object({
    ids: z
      .string()
      .max(200)
      .transform((v) => [...new Set(v.split(',').filter(Boolean))])
      .pipe(z.array(UniverseIdSchema).min(1).max(4)),
  })
  .strict();

export const MarketCompareResponseSchema = z.object({
  games: z.array(z.object({ game: MarketCardSchema, daily: z.array(MarketDailyPointSchema) })),
  isDemo: z.boolean(),
});
export type MarketCompareResponse = z.infer<typeof MarketCompareResponseSchema>;

export const MARKET_STUDIO_SORTS = ['players', 'growth', 'drops', 'games', 'new'] as const;
export const MarketStudiosQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional(),
    sort: z.enum(MARKET_STUDIO_SORTS).default('players'),
    page: z.coerce.number().int().min(1).max(200).default(1),
  })
  .strict();
export type MarketStudiosQuery = z.infer<typeof MarketStudiosQuerySchema>;

export const MarketStudioCardSchema = z.object({
  type: z.enum(['User', 'Group']),
  creatorId: z.string(),
  name: z.string(),
  games: z.number().int(),
  playing: z.number().nonnegative(),
  avg7: z.number().nonnegative(),
  change7: z.number().nullable(),
  /** Earliest first reading among its games: when we discovered the studio. */
  firstSeenAt: z.iso.datetime(),
  top: z.array(z.object({ universeId: z.string(), name: z.string(), iconUrl: z.url().nullable() })),
});
export type MarketStudioCardDto = z.infer<typeof MarketStudioCardSchema>;

export const MarketStudiosResponseSchema = z.object({
  studios: z.array(MarketStudioCardSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  isDemo: z.boolean(),
});
export type MarketStudiosResponse = z.infer<typeof MarketStudiosResponseSchema>;

export const MarketStudioParamsSchema = z
  .object({ type: z.enum(['User', 'Group']), creatorId: UniverseIdSchema })
  .strict();

export const MarketStudioDetailSchema = z.object({
  studio: MarketStudioCardSchema,
  games: z.array(MarketCardSchema),
  /** Sum of daily average players across its tracked games. */
  daily: z.array(z.object({ day: z.iso.date(), avg: z.number().nonnegative(), games: z.number() })),
  url: z.url(),
  isDemo: z.boolean(),
});
export type MarketStudioDetailDto = z.infer<typeof MarketStudioDetailSchema>;

// ── Saved games, lists and alerts: one member's own data in one studio ──

export const MarketSavedGameSchema = z.object({
  game: MarketCardSchema,
  savedAt: z.iso.datetime(),
  playingAtSave: z.number().int().nullable(),
  avg7AtSave: z.number().nullable(),
  visitsAtSave: z.number().nullable(),
  /** Players now against players at save time (by 7-day average when both exist). */
  changeSinceSave: z.number().nullable(),
  note: z.string().nullable(),
  alerts: z.boolean(),
  listIds: z.array(z.string()),
  /** Daily averages since 30 days before it was saved. */
  daily: z.array(MarketDailyPointSchema),
});
export type MarketSavedGameDto = z.infer<typeof MarketSavedGameSchema>;

export const MarketWatchlistSchema = z.object({
  id: z.string(),
  name: z.string(),
  games: z.number().int(),
  createdAt: z.iso.datetime(),
});
export type MarketWatchlistDto = z.infer<typeof MarketWatchlistSchema>;

export const MarketAlertSchema = z.object({
  id: z.string(),
  universeId: z.string(),
  gameName: z.string(),
  iconUrl: z.url().nullable(),
  kind: z.enum(['spike', 'drop', 'peak', 'milestone']),
  message: z.string(),
  createdAt: z.iso.datetime(),
  read: z.boolean(),
});
export type MarketAlertDto = z.infer<typeof MarketAlertSchema>;

export const MarketSavedResponseSchema = z.object({
  saved: z.array(MarketSavedGameSchema),
  lists: z.array(MarketWatchlistSchema),
  alerts: z.array(MarketAlertSchema),
  unread: z.number().int(),
});
export type MarketSavedResponse = z.infer<typeof MarketSavedResponseSchema>;

export const MarketSavedIdsSchema = z.object({
  ids: z.array(z.string()),
  unread: z.number().int(),
});
export type MarketSavedIds = z.infer<typeof MarketSavedIdsSchema>;

export const MarketSaveParamsSchema = z
  .object({ orgId: IdSchema, universeId: UniverseIdSchema })
  .strict();
export const MarketListParamsSchema = z.object({ orgId: IdSchema, listId: IdSchema }).strict();
export const MarketListItemParamsSchema = z
  .object({ orgId: IdSchema, listId: IdSchema, universeId: UniverseIdSchema })
  .strict();

export const SaveMarketGameRequestSchema = z
  .object({ universeId: UniverseIdSchema, listId: IdSchema.optional() })
  .strict();
export type SaveMarketGameRequest = z.infer<typeof SaveMarketGameRequestSchema>;

export const UpdateMarketSaveRequestSchema = z
  .object({
    note: z.string().trim().max(2000).nullable().optional(),
    alerts: z.boolean().optional(),
  })
  .strict();
export type UpdateMarketSaveRequest = z.infer<typeof UpdateMarketSaveRequestSchema>;

export const MarketListNameRequestSchema = z
  .object({ name: z.string().trim().min(1).max(80) })
  .strict();
export type MarketListNameRequest = z.infer<typeof MarketListNameRequestSchema>;

export const MarketRobloxSearchQuerySchema = z
  .object({ q: z.string().trim().min(2).max(80) })
  .strict();
export type MarketRobloxSearchQuery = z.infer<typeof MarketRobloxSearchQuerySchema>;
/** Games Roblox's own search returned, now tracked and sampled once. */
export const MarketRobloxSearchResponseSchema = z.object({
  games: z.array(MarketCardSchema),
  isDemo: z.boolean(),
});
export type MarketRobloxSearchResponse = z.infer<typeof MarketRobloxSearchResponseSchema>;
