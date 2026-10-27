import type { AgentsService } from '@luaflow/agents';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  AgentParamsSchema,
  AgentRunListQuerySchema,
  AgentRunParamsSchema,
  AskStudioRequestSchema,
  CreateAgentRequestSchema,
  OrgParamsSchema,
  UpdateAgentRequestSchema,
  type AgentDto,
  type AgentListDto,
  type AgentRunDetailDto,
  type AgentRunDto,
  type AgentRunListDto,
  type AgentRunListQuery,
  type AskStudioRequest,
  type CreateAgentRequest,
  type UpdateAgentRequest,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { AGENTS, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const agentParams = new ZodValidationPipe(AgentParamsSchema);

type AgentParams = { orgId: string; agentId: string };

/** Agents (saved recipes), their runs, and "Ask your studio". Every decision is the service's. */
@Controller()
export class AgentsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(AGENTS) private readonly agents: AgentsService,
  ) {}

  @Get('orgs/:orgId/agents')
  async list(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<AgentListDto & { provider: 'anthropic' | 'mock' | 'off'; model: string | null }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      items: await this.agents.list(ctx),
      provider: this.agents.provider,
      model: this.agents.modelName,
    };
  }

  @Post('orgs/:orgId/agents')
  @HttpCode(201)
  async create(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateAgentRequestSchema)) body: CreateAgentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ agent: AgentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { agent: await this.agents.create(ctx, body, meta) };
  }

  @Get('orgs/:orgId/agents/:agentId')
  async get(
    @Auth() auth: RequestAuth,
    @Param(agentParams) params: AgentParams,
  ): Promise<{ agent: AgentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { agent: await this.agents.get(ctx, params.agentId) };
  }

  @Patch('orgs/:orgId/agents/:agentId')
  async update(
    @Auth() auth: RequestAuth,
    @Param(agentParams) params: AgentParams,
    @Body(new ZodValidationPipe(UpdateAgentRequestSchema)) body: UpdateAgentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ agent: AgentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { agent: await this.agents.update(ctx, params.agentId, body, meta) };
  }

  @Delete('orgs/:orgId/agents/:agentId')
  @HttpCode(204)
  async remove(
    @Auth() auth: RequestAuth,
    @Param(agentParams) params: AgentParams,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.agents.remove(ctx, params.agentId, meta);
  }

  @Post('orgs/:orgId/agents/:agentId/runs')
  @HttpCode(202)
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute' } })
  async runNow(
    @Auth() auth: RequestAuth,
    @Param(agentParams) params: AgentParams,
    @Meta() meta: RequestMeta,
  ): Promise<{ run: AgentRunDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { run: await this.agents.runNow(ctx, params.agentId, meta) };
  }

  @Get('orgs/:orgId/agent-runs')
  async listRuns(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(new ZodValidationPipe(AgentRunListQuerySchema)) query: AgentRunListQuery,
  ): Promise<AgentRunListDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.agents.listRuns(ctx, query) };
  }

  @Post('orgs/:orgId/agent-runs')
  @HttpCode(202)
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute' } })
  async ask(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(AskStudioRequestSchema)) body: AskStudioRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ run: AgentRunDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { run: await this.agents.ask(ctx, body, meta) };
  }

  @Get('orgs/:orgId/agent-runs/:runId')
  async getRun(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(AgentRunParamsSchema)) params: { orgId: string; runId: string },
  ): Promise<{ run: AgentRunDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { run: await this.agents.getRun(ctx, params.runId) };
  }
}
