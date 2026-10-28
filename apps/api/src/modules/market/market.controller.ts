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
  type MarketRobloxSearchQuery,
  type MarketRobloxSearchResponse,
  type MarketStudioDetailDto,
  type MarketStudiosQuery,
  type MarketStudiosResponse,
  type TrackMarketGameRequest,
} from '@luaflow/contracts';
import type { BillingService } from '@luaflow/billing';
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

  @Get('discover')
  discover(
    @Auth() _auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketDiscoverQuerySchema)) query: MarketDiscoverQuery,
  ): Promise<MarketDiscoverResponse> {
    return this.discovery.discover(query);
  }

  @Get('finder')
  finder(
    @Auth() _auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketFinderQuerySchema)) query: MarketFinderQuery,
  ): Promise<MarketFinderResponse> {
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

  @Get('intel/:universeId')
  intel(
    @Auth() _auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketGameParamsSchema)) params: { universeId: string },
  ): Promise<MarketIntelDto> {
    return this.discovery.intel(params.universeId);
  }

  @Get('compare')
  compare(
    @Auth() _auth: RequestAuth,
    @Query(new ZodValidationPipe(MarketCompareQuerySchema)) query: { ids: string[] },
  ): Promise<MarketCompareResponse> {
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
