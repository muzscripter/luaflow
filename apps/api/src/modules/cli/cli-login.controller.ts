import type { RequestMeta } from '@luaflow/audit-log';
import type { CliAiService } from '@luaflow/billing';
import {
  AppError,
  CliCodeParamsSchema,
  ClaimCliLoginSchema,
  StartCliLoginSchema,
  type CliIdentityDto,
  type CliLoginClaim,
  type CliLoginInfo,
  type CliLoginStarted,
  type StartCliLogin,
} from '@luaflow/contracts';
import type { AgentTokenService, CliLoginService } from '@luaflow/mcp';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import { perBearerKey } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { AGENT_TOKENS, CLI_CHAT, CLI_LOGIN, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const codeParams = new ZodValidationPipe(CliCodeParamsSchema);

/**
 * `shiplua` signs in with a code its owner approves on the website ("Is this you?"), then holds a
 * personal shipLua token. `logout` revokes that token; `me` is `shiplua whoami`.
 */
@Controller()
export class CliLoginController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(AGENT_TOKENS) private readonly tokens: AgentTokenService,
    @Inject(CLI_LOGIN) private readonly login: CliLoginService,
    @Inject(CLI_CHAT) private readonly cli: { access: CliAiService },
  ) {}

  private principal(request: FastifyRequest) {
    const header = request.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    return this.tokens.authenticate(token || undefined);
  }

  // ───────────── CLI ─────────────

  @Public()
  @Post('cli/login')
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  start(
    @Body(new ZodValidationPipe(StartCliLoginSchema)) body: StartCliLogin,
    @Meta() meta: RequestMeta,
  ): Promise<CliLoginStarted> {
    return this.login.start(body, meta);
  }

  @Public()
  @Post('cli/login/claim')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  claim(
    @Body(new ZodValidationPipe(ClaimCliLoginSchema)) body: { deviceCode: string },
    @Meta() meta: RequestMeta,
  ): Promise<CliLoginClaim> {
    return this.login.claim(body.deviceCode, meta);
  }

  @Public()
  @Get('cli/me')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async me(@Req() request: FastifyRequest): Promise<CliIdentityDto> {
    return this.login.identity(await this.principal(request));
  }

  @Public()
  @Post('cli/logout')
  @HttpCode(204)
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async logout(@Req() request: FastifyRequest, @Meta() meta: RequestMeta): Promise<void> {
    const principal = await this.principal(request);
    await this.tokens.revoke(principal.ctx, principal.tokenId, meta);
  }

  // ───────────── Website ─────────────

  @Get('orgs/:orgId/cli/logins/:userCode')
  async info(
    @Auth() auth: RequestAuth,
    @Param(codeParams) params: { orgId: string; userCode: string },
  ): Promise<{ login: CliLoginInfo }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { login: await this.login.get(ctx, params.userCode) };
  }

  @Post('orgs/:orgId/cli/logins/:userCode/approve')
  @HttpCode(204)
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute' } })
  async approve(
    @Auth() auth: RequestAuth,
    @Param(codeParams) params: { orgId: string; userCode: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    // The CLI is for beta testers and Pro and up: turn the code down, so the waiting terminal stops
    // polling, and tell the person here why.
    const access = await this.cli.access.signInAccess(ctx);
    if (!access.allowed) {
      await this.login.deny(ctx, params.userCode, meta);
      throw new AppError(
        'plan_limit_reached',
        access.reason ?? 'The shipLua CLI is not included in this plan.',
      );
    }
    await this.login.approve(ctx, params.userCode, meta);
  }

  @Post('orgs/:orgId/cli/logins/:userCode/deny')
  @HttpCode(204)
  async deny(
    @Auth() auth: RequestAuth,
    @Param(codeParams) params: { orgId: string; userCode: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.login.deny(ctx, params.userCode, meta);
  }
}
