import {
  AppError,
  CliChatRequestSchema,
  OrgParamsSchema,
  SetAiModeRequestSchema,
  type CliAiStatusDto,
  type CliChatRequest,
  type CliChatResponseDto,
  type CliFeaturesDto,
  type SetAiModeRequest,
} from '@luaflow/contracts';
import type { CliChatService } from '@luaflow/agents';
import type { CliAiService } from '@luaflow/billing';
import type { AgentTokenService } from '@luaflow/mcp';
import type { OrgsService } from '@luaflow/orgs';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Auth, Public } from '../../common/decorators.js';
import { perBearerKey } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { AGENT_TOKENS, CLI_CHAT, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const modeBody = new ZodValidationPipe(SetAiModeRequestSchema);

/**
 * `shiplua chat` and the AI mode. The CLI uses its personal shipLua token (bearer, no cookie);
 * the dashboard toggle uses the session. Provider keys stay on this server.
 */
@Controller()
export class CliController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(AGENT_TOKENS) private readonly tokens: AgentTokenService,
    @Inject(CLI_CHAT) private readonly cli: { access: CliAiService; chat: CliChatService },
  ) {}

  private async principal(request: FastifyRequest) {
    const header = request.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const ctx = (await this.tokens.authenticate(token || undefined)).ctx;
    // The CLI is for beta testers, staff and Pro and up: personal tokens on Individual are turned
    // down here too, own AI key or not, with the same upgrade message as link sign-in.
    const access = await this.cli.access.signInAccess(ctx);
    if (!access.allowed) {
      throw new AppError(
        'plan_limit_reached',
        access.reason ?? 'The shipLua CLI is not included in this plan.',
      );
    }
    return ctx;
  }

  @Public()
  @Get('cli/ai')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async status(@Req() request: FastifyRequest): Promise<CliAiStatusDto> {
    return this.cli.access.status(await this.principal(request));
  }

  @Public()
  @Put('cli/ai')
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async setMode(
    @Req() request: FastifyRequest,
    @Body(modeBody) body: SetAiModeRequest,
  ): Promise<CliAiStatusDto> {
    return this.cli.access.setMode(await this.principal(request), body.mode);
  }

  /** The dashboard's features for /features: what is open, locked (plan, two-step, role) or web-approved. */
  @Public()
  @Get('cli/features')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async features(@Req() request: FastifyRequest): Promise<CliFeaturesDto> {
    return this.cli.access.features(await this.principal(request));
  }

  @Public()
  @Post('cli/chat')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async chat(
    @Req() request: FastifyRequest,
    @Body(new ZodValidationPipe(CliChatRequestSchema)) body: CliChatRequest,
  ): Promise<CliChatResponseDto> {
    return this.cli.chat.turn(await this.principal(request), body);
  }

  /**
   * The same turn as cli/chat, with the answer text streamed as Server-Sent Events: `text`
   * events while the model writes, then one `done` event with the whole turn (credits, usage,
   * continuation). Nothing is sent before the first text, so refusals (sign-in, plan, credits)
   * still answer with their normal status; an error after that arrives as an `error` event.
   */
  @Public()
  @Post('cli/chat/stream')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async chatStream(
    @Req() request: FastifyRequest,
    @Body(new ZodValidationPipe(CliChatRequestSchema)) body: CliChatRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const ctx = await this.principal(request);
    const raw = reply.raw;
    let open = false;
    const send = (event: string, data: unknown) => {
      if (!open) {
        reply.hijack();
        raw.writeHead(200, {
          ...(reply.getHeaders() as Record<string, string>),
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store, no-transform',
          'x-accel-buffering': 'no',
        });
        open = true;
      }
      if (!raw.writableEnded) raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    let turn: CliChatResponseDto;
    try {
      turn = await this.cli.chat.turn(ctx, body, (text) => send('text', { text }));
    } catch (error) {
      // Before the first byte the normal error answer still works.
      if (!open) throw error;
      send(
        'error',
        error instanceof AppError
          ? { code: error.code, message: error.message }
          : { code: 'internal', message: 'The reply stopped. Try again.' },
      );
      raw.end();
      return;
    }
    if (!open) {
      // No text at all (tool calls only): a plain JSON answer, like cli/chat.
      await reply.status(200).send(turn);
      return;
    }
    send('done', turn);
    raw.end();
  }

  // ───────────── Dashboard toggle ─────────────

  @Get('orgs/:orgId/ai-mode')
  async dashboardStatus(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<CliAiStatusDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.cli.access.status(ctx);
  }

  @Put('orgs/:orgId/ai-mode')
  async dashboardSetMode(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(modeBody) body: SetAiModeRequest,
  ): Promise<CliAiStatusDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.cli.access.setMode(ctx, body.mode);
  }
}
