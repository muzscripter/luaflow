import type { RequestMeta } from '@luaflow/audit-log';
import {
  AcceptTaskDraftRequestSchema,
  PlanSettingsSchema,
  type PlanSettingsDto,
  AppError,
  CreateAgentTokenRequestSchema,
  IdSchema,
  OrgParamsSchema,
  type AcceptTaskDraftRequest,
  type AgentTokenCreatedDto,
  type AgentTokenListDto,
  type CreateAgentTokenRequest,
  type TaskDetailDto,
  type TaskDraftDto,
  type TaskDraftListDto,
} from '@luaflow/contracts';
import type { CliAiService } from '@luaflow/billing';
import type { AgentPrincipal, AgentTokenService, McpServer } from '@luaflow/mcp';
import type { OrgsService } from '@luaflow/orgs';
import type { WorkService } from '@luaflow/work';
import {
  Body,
  Controller,
  Delete,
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
import { z } from 'zod';
import { Auth, Meta, Public } from '../../common/decorators.js';
import { perBearerKey } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { AGENT_TOKENS, CLI_CHAT, MCP, ORGS, WORK } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const tokenParams = new ZodValidationPipe(
  z.object({ orgId: IdSchema, tokenId: IdSchema }).strict(),
);
const draftParams = new ZodValidationPipe(
  z.object({ orgId: IdSchema, draftId: IdSchema }).strict(),
);

/**
 * The MCP endpoint for Claude Code, Codex and Cursor (bearer token, no cookie), and the website
 * routes where a person creates those tokens and decides on the tasks the tools propose.
 */
@Controller()
export class McpController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(WORK) private readonly work: WorkService,
    @Inject(AGENT_TOKENS) private readonly tokens: AgentTokenService,
    @Inject(MCP) private readonly mcp: McpServer,
    @Inject(CLI_CHAT) private readonly cli: { access: CliAiService },
  ) {}

  // ───────────── MCP (Streamable HTTP, stateless, JSON responses) ─────────────

  @Public()
  @Post('mcp')
  @RouteConfig({ rateLimit: { max: 120, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async rpc(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    let principal: AgentPrincipal;
    try {
      principal = await this.tokens.authenticate(bearer(request));
    } catch (error) {
      if (error instanceof AppError && error.code === 'unauthenticated') {
        void reply.header('www-authenticate', 'Bearer realm="shipLua", error="invalid_token"');
        void reply.code(401).send({ error: { code: error.code, message: error.message } });
        return;
      }
      throw error;
    }
    // The shipLua CLI is for beta testers and Pro and up. Other AI tools keep the hosted MCP on
    // every plan; a client that hides its name only gets that same every-plan MCP.
    if (isShipLuaCli(request)) {
      const access = await this.cli.access.access(principal.ctx);
      if (!access.allowed) {
        void reply.code(402).send({
          error: {
            code: 'plan_limit_reached',
            message: access.reason ?? 'The shipLua CLI is not included in this plan.',
          },
        });
        return;
      }
    }
    const result = await this.mcp.handle(principal, request.body);
    void reply.code(result.status);
    if (result.body === undefined) {
      void reply.send();
    } else {
      void reply.type('application/json').send(result.body);
    }
  }

  /** No server-initiated stream and no sessions to end. */
  @Public()
  @Get('mcp')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  noStream(@Res() reply: FastifyReply): void {
    this.notAllowed(reply);
  }

  @Public()
  @Delete('mcp')
  noSession(@Res() reply: FastifyReply): void {
    this.notAllowed(reply);
  }

  private notAllowed(@Res() reply: FastifyReply): void {
    void reply.header('allow', 'POST').code(405).send();
  }

  // ───────────── Website: tokens ─────────────

  @Get('orgs/:orgId/agent-tokens')
  async listTokens(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<AgentTokenListDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.tokens.list(ctx);
  }

  @Post('orgs/:orgId/agent-tokens')
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  async createToken(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateAgentTokenRequestSchema)) body: CreateAgentTokenRequest,
    @Meta() meta: RequestMeta,
  ): Promise<AgentTokenCreatedDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.tokens.create(ctx, body, meta);
  }

  @Delete('orgs/:orgId/agent-tokens/:tokenId')
  @HttpCode(204)
  async revokeToken(
    @Auth() auth: RequestAuth,
    @Param(tokenParams) params: { orgId: string; tokenId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.tokens.revoke(ctx, params.tokenId, meta);
  }

  // ───────────── Website: drafts ─────────────

  @Get('orgs/:orgId/task-drafts')
  async listDrafts(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<TaskDraftListDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.work.listDrafts(ctx) };
  }

  @Get('orgs/:orgId/plan-settings')
  async planSettings(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<PlanSettingsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.work.planSettings(ctx);
  }

  @Put('orgs/:orgId/plan-settings')
  async savePlanSettings(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(PlanSettingsSchema)) body: PlanSettingsDto,
    @Meta() meta: RequestMeta,
  ): Promise<PlanSettingsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.work.setPlanSettings(ctx, body, meta);
  }

  @Post('orgs/:orgId/task-drafts/:draftId/accept')
  async acceptDraft(
    @Auth() auth: RequestAuth,
    @Param(draftParams) params: { orgId: string; draftId: string },
    @Body(new ZodValidationPipe(AcceptTaskDraftRequestSchema)) body: AcceptTaskDraftRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ draft: TaskDraftDto; task: TaskDetailDto | null }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.work.acceptDraft(ctx, params.draftId, body, meta);
  }

  @Post('orgs/:orgId/task-drafts/:draftId/dismiss')
  @HttpCode(204)
  async dismissDraft(
    @Auth() auth: RequestAuth,
    @Param(draftParams) params: { orgId: string; draftId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.work.dismissDraft(ctx, params.draftId, meta);
  }
}

function isShipLuaCli(request: FastifyRequest): boolean {
  const agent = request.headers['user-agent'];
  return typeof agent === 'string' && agent.startsWith('shiplua-cli/');
}

function bearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  return typeof header === 'string' && header.startsWith('Bearer ')
    ? header.slice(7).trim()
    : undefined;
}
