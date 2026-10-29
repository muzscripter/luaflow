import {
  assertMarketEntitled,
  finderUsesAdvanced,
  marketUnlock,
  type BillingService,
} from '@luaflow/billing';
import {
  MarketCompareQuerySchema,
  MarketDiscoverQuerySchema,
  MarketFinderQuerySchema,
  MarketGameParamsSchema,
  MarketOpportunitiesQuerySchema,
  MarketQuerySchema,
  MarketRobloxSearchQuerySchema,
  MarketStudioParamsSchema,
  MarketStudiosQuerySchema,
  MarketUnlockQuerySchema,
  TrackMarketGameRequestSchema,
  type MarketCompareResponse,
  type MarketDiscoverQuery,
  type MarketDiscoverResponse,
  type MarketFacetsDto,
  type MarketThemesResponse,
  type MarketFinderQuery,
  type MarketFinderResponse,
  type MarketGameDetailDto,
  type MarketIntelDto,
  type MarketOpportunitiesQuery,
  type MarketOpportunitiesResponse,
  type MarketQuery,
  type MarketResponse,
  type MarketTrendInsights,
  type MarketRobloxSearchQuery,
  type MarketRobloxSearchResponse,
  type MarketStudioDetailDto,
  type MarketStudiosQuery,
  type MarketStudiosResponse,
  type MarketUnlockDto,
  type MarketUnlockQuery,
  type TrackMarketGameRequest,
} from '@luaflow/contracts';
import type { MarketDiscoveryService, MarketLookupService, MarketService } from '@luaflow/market';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth } from '../../common/decorators.js';
import { perIdentityKey } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { BILLING, MARKET, MARKET_DISCOVERY, MARKET_LOOKUP } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { limitOpportunities } from './opportunity-limit.js';

/**
 * Market: public numbers for tracked Roblox games. Global data, not tied to a studio, so any
 * signed-in person can read it; nothing here reads or reveals a studio's own analytics.
 * Plan locks are enforced here — locked scores and series never leave the server.
 */
@Controller('market')
export class MarketController {
  constructor(
    @Inject(MARKET) private readonly market: MarketService,
    @Inject(MARKET_DISCOVERY) private readonly discovery: MarketDiscoveryService,
    @Inject(MARKET_LOOKUP) private readonly lookup: MarketLookupService,
    @Inject(BILLING) private readonly billing: BillingService,
  ) {}

  @Get()
  list(
    @Auth() _auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketQuerySchema)) query: MarketQuery,
  ): Promise<MarketResponse> {
    return this.market.list(query);
  }

  @Get('games/:universeId')
  game(
    @Auth() _auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketGameParamsSchema)) params: { universeId: string },
  ): Promise<MarketGameDetailDto> {
    return this.market.game(params.universeId);
  }

  @Post('track')
  @HttpCode(202)
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 hour', keyGenerator: perIdentityKey } })
  track(
    @Auth() _auth: RequestAuth,
    @Body(new ZodValidationPipe(TrackMarketGameRequestSchema)) body: TrackMarketGameRequest,
  ): Promise<{ universeId: string }> {
    return this.lookup.open(body.link);
  }

  /** Roblox's own search, for names the tracked set does not have yet. */
  @Get('roblox-search')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '10 minutes', keyGenerator: perIdentityKey } })
  robloxSearch(
    @Auth() _auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketRobloxSearchQuerySchema)) query: MarketRobloxSearchQuery,
  ): Promise<MarketRobloxSearchResponse> {
    return this.lookup.search(query.q);
  }

  @Get('trend-insights')
  trendInsights(@Auth() _auth: RequestAuth): Promise<MarketTrendInsights> {
    return this.market.trendInsights();
  }

  @Get('discover')
  discover(
    @Auth() _auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketDiscoverQuerySchema)) query: MarketDiscoverQuery,
  ): Promise<MarketDiscoverResponse> {
    return this.discovery.discover(query);
  }

  @Get('finder')
  async finder(
    @Auth() auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketFinderQuerySchema)) query: MarketFinderQuery,
  ): Promise<MarketFinderResponse> {
    const { limits } = await this.billing.limitsForUser(auth.user.id);
    if (finderUsesAdvanced(query) && !limits.marketFinderAdvanced) {
      assertMarketEntitled(limits, 'market.finder.advanced');
    }
    return this.discovery.finder(query);
  }

  @Get('facets')
  facets(@Auth() _auth: RequestAuth): Promise<MarketFacetsDto> {
    return this.discovery.facets();
  }

  @Get('themes')
  themes(@Auth() _auth: RequestAuth): Promise<MarketThemesResponse> {
    return this.discovery.themes();
  }

  @Get('opportunities')
  async opportunities(
    @Auth() auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketOpportunitiesQuerySchema)) query: MarketOpportunitiesQuery,
  ): Promise<MarketOpportunitiesResponse> {
    const [result, { limits }] = await Promise.all([
      this.discovery.opportunities(query),
      this.billing.limitsForUser(auth.user.id),
    ]);
    return limitOpportunities(result, limits.marketOpportunities);
  }

  /** Access screen copy for a locked Market feature (no sensitive rows). */
  @Get('unlock')
  unlock(
    @Auth() _auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketUnlockQuerySchema)) query: MarketUnlockQuery,
  ): MarketUnlockDto {
    return marketUnlock(query.feature);
  }

  @Get('intel/:universeId')
  async intel(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketGameParamsSchema)) params: { universeId: string },
  ): Promise<MarketIntelDto> {
    const [{ limits }, full] = await Promise.all([
      this.billing.limitsForUser(auth.user.id),
      this.discovery.intel(params.universeId),
    ]);
    if (limits.marketIntelFull) return { ...full, locked: null };
    // Summary only: strip fields that would leak paid intel (hourly, scores, peers, charts, estimates).
    return {
      ...full,
      hourly: [],
      parts: [],
      confidence: null,
      reasons: [],
      similar: [],
      similarSource: 'none',
      charts: [],
      profile: {
        robloxUrl: full.profile.robloxUrl,
        communityUrl: full.profile.communityUrl,
        communityMembers: null,
        links: [],
        passes: null,
        profiledAt: full.profile.profiledAt,
        estimates: {
          visitMinutes: null,
          visitBasis: null,
          visitsPerDay: null,
          favoritesPer1kVisits: null,
          topEarningRank: null,
        },
      },
      locked: { depth: 'summary', unlock: marketUnlock('market.intel.full') },
    };
  }

  @Get('compare')
  async compare(
    @Auth() auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketCompareQuerySchema)) query: { ids: string[] },
  ): Promise<MarketCompareResponse> {
    const { limits } = await this.billing.limitsForUser(auth.user.id);
    assertMarketEntitled(limits, 'market.compare', { compareCount: query.ids.length });
    return this.discovery.compare(query.ids);
  }

  @Get('studios')
  studios(
    @Auth() _auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketStudiosQuerySchema)) query: MarketStudiosQuery,
  ): Promise<MarketStudiosResponse> {
    return this.discovery.studios(query);
  }

  @Get('studios/:type/:creatorId')
  studio(
    @Auth() _auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketStudioParamsSchema))
    params: { type: 'User' | 'Group'; creatorId: string },
  ): Promise<MarketStudioDetailDto> {
    return this.discovery.studio(params.type, params.creatorId);
  }
}
