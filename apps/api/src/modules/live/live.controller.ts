import { AppError, ProjectParamsSchema } from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import type { ProjectsService } from '@luaflow/projects';
import { Controller, Get, Inject, Param, Req, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Auth } from '../../common/decorators.js';
import type { LiveEvents } from '../../common/live-events.js';
import type { RequestAuth } from '../../common/request-context.js';
import { LIVE_EVENTS, ORGS, PROJECTS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const HEARTBEAT_MS = 25_000;

/**
 * Server-Sent Events for an open dashboard: "a check finished", "events arrived", "a funnel was
 * saved from Studio". The dashboard refetches what it shows; nothing else goes over the stream.
 */
@Controller()
export class LiveController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(PROJECTS) private readonly projects: ProjectsService,
    @Inject(LIVE_EVENTS) private readonly live: LiveEvents,
  ) {}

  @Get('orgs/:orgId/projects/:projectId/live')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  async stream(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(ProjectParamsSchema)) params: { orgId: string; projectId: string },
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    // Same 404 as every other route for a game outside the member's studio or teams.
    await this.projects.get(ctx, params.projectId);
    const raw = reply.raw;
    let unsubscribe: (() => void) | null = null;
    unsubscribe = this.live.subscribe(ctx.org.id, params.projectId, (event) => {
      raw.write(`event: update\ndata: ${JSON.stringify(event)}\n\n`);
    });
    if (!unsubscribe) {
      throw new AppError('rate_limited', 'Too many open dashboards for this game. Close a tab.');
    }
    reply.hijack();
    raw.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string>),
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    raw.write('retry: 5000\n\n');
    const heartbeat = setInterval(() => raw.write(': ping\n\n'), HEARTBEAT_MS);
    request.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe?.();
    });
  }
}
