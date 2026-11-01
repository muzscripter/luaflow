import { PLUGIN_VERSION_HEADER, type StudioLinkService } from '@luaflow/studio';
import { Controller, Get, Inject, Req } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { Public } from '../../common/decorators.js';
import type { LiveEvent, LiveEvents } from '../../common/live-events.js';
import { perBearerKey } from '../../common/rate-limits.js';
import { LIVE_EVENTS, STUDIO } from '../../common/tokens.js';

/** How long one plugin request waits for a change. Kept under Studio's HTTP timeout. */
const WAIT_MS = 20_000;
/** After the first change, wait this long for others so a burst becomes one answer. */
const GATHER_MS = 300;

/**
 * Long poll for the Studio plugin, which cannot hold an event stream open: the request waits
 * until something changes for its game or its studio (an Agent edited on the dashboard, a
 * check finished), then answers with what kind of thing changed. The plugin reads that part
 * again and asks right away for the next change. Only kinds and fixed phrases go out, as on
 * the dashboard's stream. One API instance hears its own changes only, so the plugin also
 * reads on a timer.
 */
@Controller()
export class StudioLiveController {
  constructor(
    @Inject(STUDIO) private readonly studio: StudioLinkService,
    @Inject(LIVE_EVENTS) private readonly live: LiveEvents,
  ) {}

  @Public()
  @Get('studio/live')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async wait(@Req() request: FastifyRequest): Promise<{ events: LiveEvent[] }> {
    const header = request.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice(7).trim()
        : undefined;
    const reported = request.headers[PLUGIN_VERSION_HEADER];
    const principal = await this.studio.authenticate(
      token,
      typeof reported === 'string' ? reported : undefined,
    );
    const events: LiveEvent[] = [];
    // The connection, not the request: a request's own 'close' can fire once it is read.
    const socket = request.raw.socket;
    return new Promise((resolve) => {
      let timer: NodeJS.Timeout | undefined;
      let unsubscribe: (() => void) | null = null;
      const finish = () => {
        clearTimeout(timer);
        unsubscribe?.();
        unsubscribe = null;
        socket.off('close', finish);
        resolve({ events });
      };
      unsubscribe = this.live.subscribeWithOrg(
        principal.ctx.org.id,
        principal.project.id,
        (event) => {
          events.push(event);
          if (events.length === 1) {
            clearTimeout(timer);
            timer = setTimeout(finish, GATHER_MS);
          }
        },
      );
      // Too many listeners: answer now; the plugin falls back to its timer.
      if (!unsubscribe) {
        resolve({ events });
        return;
      }
      timer = setTimeout(finish, WAIT_MS);
      socket.on('close', finish);
    });
  }
}
