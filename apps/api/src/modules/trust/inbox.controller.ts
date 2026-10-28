import {
  InboxMarkRequestSchema,
  type InboxMarkRequest,
  type InboxResponse,
  type WhatsNewResponse,
} from '@luaflow/contracts';
import type { InboxService } from '@luaflow/trust';
import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth } from '../../common/decorators.js';
import { perIdentityKey } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { INBOX } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const markRateLimit = { max: 120, timeWindow: '1 minute', keyGenerator: perIdentityKey };

/** A signed-in person's inbox. Release notes are What's new, not inbox items. */
@Controller('inbox')
export class InboxController {
  constructor(@Inject(INBOX) private readonly inbox: InboxService) {}

  @Get()
  list(@Auth() auth: RequestAuth): Promise<InboxResponse> {
    return this.inbox.list(auth.user);
  }

  @Get('whats-new')
  whatsNew(@Auth() auth: RequestAuth): Promise<WhatsNewResponse> {
    return this.inbox.whatsNew(auth.user);
  }

  @Get('unread-count')
  async unread(@Auth() auth: RequestAuth): Promise<{ unread: number }> {
    return { unread: await this.inbox.unreadCount(auth.user) };
  }

  @Post('mark')
  @HttpCode(204)
  @RouteConfig({ rateLimit: markRateLimit })
  async mark(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(InboxMarkRequestSchema)) body: InboxMarkRequest,
  ): Promise<void> {
    await this.inbox.mark(auth.user.id, body);
  }

  @Post('read-all')
  @HttpCode(204)
  @RouteConfig({ rateLimit: markRateLimit })
  async readAll(@Auth() auth: RequestAuth): Promise<void> {
    await this.inbox.markAllRead(auth.user);
  }
}
