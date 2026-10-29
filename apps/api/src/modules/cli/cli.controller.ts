import {
  CliChatRequestSchema,
  OrgParamsSchema,
  SetAiModeRequestSchema,
  type CliAiStatusDto,
  type CliChatRequest,
  type CliChatResponseDto,
  type SetAiModeRequest,
} from '@luaflow/contracts';
import type { CliChatService } from '@luaflow/agents';
import type { CliAiService, BillingService } from '@luaflow/billing';
import type { AgentTokenService } from '@luaflow/mcp';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { Auth, Public } from '../../common/decorators.js';
import { perBearerKey } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { AGENT_TOKENS, BILLING, CLI_CHAT, ORGS } from '../../common/tokens.js';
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
    @Inject(BILLING) private readonly billing: BillingService,
    @Inject(AGENT_TOKENS) private readonly tokens: AgentTokenService,
    @Inject(CLI_CHAT) private readonly cli: { access: CliAiService; chat: CliChatService },
  ) {}

  private async principal(request: FastifyRequest) {
    const header = request.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    return (await this.tokens.authenticate(token || undefined)).ctx;
  }

  @Public()
  @Get('cli/ai')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async status(@Req() request: FastifyRequest): Promise<CliAiStatusDto> {
    return this.cli.access.status(await this.principal(request));
  }

  @Public()
  @Get('cli/usage')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async usage(@Req() request: FastifyRequest) {
    const ctx = await this.principal(request);
    return {
      status: await this.cli.access.status(ctx),
      policy: await this.billing.policyStatus(ctx),
      usage: await this.billing.usage(ctx),
    };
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
