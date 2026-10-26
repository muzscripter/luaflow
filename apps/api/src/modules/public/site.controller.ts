import {
  ContactRequestSchema,
  type ContactRequest,
  type ShowcaseResponse,
} from '@luaflow/contracts';
import type { ContactService, ShowcaseService } from '@luaflow/site';
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Public } from '../../common/decorators.js';
import { CONTACT, SHOWCASE } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

export const contactRateLimit = {
  max: 5,
  timeWindow: '1 hour',
  keyGenerator: (request: FastifyRequest) => `contact:${request.ip}`,
};

/** Public website data. Anonymous; returns nothing about any workspace. */
@Controller('public')
export class SiteController {
  constructor(
    @Inject(SHOWCASE) private readonly showcase: ShowcaseService | null,
    @Inject(CONTACT) private readonly contact: ContactService,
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
}
