import type { MarketService } from '@luaflow/market';
import type { AppConfig } from '@luaflow/config';
import {
  ContactRequestSchema,
  WaitlistRequestSchema,
  type ContactRequest,
  type PublicSecurityControls,
  type ShowcaseResponse,
  type WaitlistRequest,
} from '@luaflow/contracts';
import type { ContactService, ShowcaseService, WaitlistService } from '@luaflow/site';
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Public } from '../../common/decorators.js';
import { CONFIG, CONTACT, SHOWCASE, WAITLIST, MARKET } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { publicSecurityControls } from './security-controls.js';

export const contactRateLimit = {
  max: 5,
  timeWindow: '1 hour',
  keyGenerator: (request: FastifyRequest) => `contact:${request.ip}`,
};

export const waitlistRateLimit = {
  max: 5,
  timeWindow: '1 hour',
  keyGenerator: (request: FastifyRequest) => `waitlist:${request.ip}`,
};

/** Public website data. Anonymous; returns nothing about any workspace. */
@Controller('public')
export class SiteController {
  constructor(
    @Inject(SHOWCASE) private readonly showcase: ShowcaseService | null,
    @Inject(CONTACT) private readonly contact: ContactService,
    @Inject(WAITLIST) private readonly waitlist: WaitlistService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(MARKET) private readonly market: MarketService,
  ) {}

  @Public()
  @Get('showcase')
  async getShowcase(@Res({ passthrough: true }) reply: FastifyReply): Promise<ShowcaseResponse> {
    void reply.header('cache-control', 'public, max-age=60');
    if (!this.showcase) {
      return {
        games: [],
        studios: [],
        totals: { playing: null, visits: null },
        isDemo: false,
        updatedAt: new Date().toISOString(),
      };
    }
    return this.showcase.get();
  }

  @Public()
  @Get('market-trend-insights')
  async marketInsights(@Res({ passthrough: true }) reply: FastifyReply) {
    void reply.header('cache-control', 'public, max-age=60');
    return this.market.trendInsights();
  }

  /** Badges for the public /security page (no secrets). */
  @Public()
  @Get('security')
  security(@Res({ passthrough: true }) reply: FastifyReply): PublicSecurityControls {
    void reply.header('cache-control', 'public, max-age=60');
    return publicSecurityControls(this.config);
  }

  @Public()
  @Post('contact')
  @HttpCode(202)
  @RouteConfig({ rateLimit: contactRateLimit })
  async postContact(
    @Body(new ZodValidationPipe(ContactRequestSchema)) body: ContactRequest,
    @Req() request: FastifyRequest,
  ): Promise<{ received: true }> {
    await this.contact.submit(body, request.ip);
    return { received: true };
  }

  @Public()
  @Post('waitlist')
  @HttpCode(202)
  @RouteConfig({ rateLimit: waitlistRateLimit })
  async postWaitlist(
    @Body(new ZodValidationPipe(WaitlistRequestSchema)) body: WaitlistRequest,
    @Req() request: FastifyRequest,
  ): Promise<{ received: true }> {
    await this.waitlist.submit(body, request.ip);
    return { received: true };
  }
}
