import {
  MarketGameParamsSchema,
  MarketQuerySchema,
  TrackMarketGameRequestSchema,
  type MarketGameDetailDto,
  type MarketQuery,
  type MarketResponse,
  type TrackMarketGameRequest,
} from '@luaflow/contracts';
import type { MarketService } from '@luaflow/market';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth } from '../../common/decorators.js';
import { perIdentityKey } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { MARKET } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

/**
 * Market: public numbers for tracked Roblox games. Global data, not tied to a studio, so any
 * signed-in person can read it; nothing here reads or reveals a studio's own analytics.
 */
@Controller('market')
export class MarketController {
  constructor(@Inject(MARKET) private readonly market: MarketService) {}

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
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 hour', keyGenerator: perIdentityKey } })
  track(
    @Auth() _auth: RequestAuth,
    @Body(new ZodValidationPipe(TrackMarketGameRequestSchema)) body: TrackMarketGameRequest,
  ): Promise<{ universeId: string }> {
    return this.market.track(body.link);
  }
}
