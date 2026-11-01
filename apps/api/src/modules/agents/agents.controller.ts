import type { AgentsService } from '@luaflow/agents';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  AgentParamsSchema,
  AgentRunListQuerySchema,
  AgentRunParamsSchema,
  AskStudioRequestSchema,
  CheckpointParamsSchema,
  CreateCheckpointRequestSchema,
  ConversationListQuerySchema,
  ConversationParamsSchema,
  SendMessageRequestSchema,
  StartConversationRequestSchema,
  GenerateDocRequestSchema,
  RateAnswerRequestSchema,
  UpdateConversationRequestSchema,
  CreateAgentRequestSchema,
  OrgParamsSchema,
  UpdateAgentRequestSchema,
  IdSchema,
  type AgentDto,
  type AgentListDto,
  type AgentRunDetailDto,
  type AgentRunDto,
  type AgentRunListDto,
  type AgentRunListQuery,
  type AskStudioRequest,
  type AiModelsDto,
  type CreateCheckpointRequest,
  type ConversationDetailDto,
  type ConversationListQuery,
  type ConversationSummaryDto,
  type SendMessageRequest,
  type StartConversationRequest,
  type GenerateDocRequest,
  type GenerateDocResponseDto,
  type RateAnswerRequest,
  type UpdateConversationRequest,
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
  Put,
  Query,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { aiRateLimit } from '../../common/rate-limits.js';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { AGENTS, ORGS, LIVE_EVENTS } from '../../common/tokens.js';
import type { LiveEvents } from '../../common/live-events.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const agentParams = new ZodValidationPipe(AgentParamsSchema);

type AgentParams = { orgId: string; agentId: string };
type ConversationParams = { orgId: string; conversationId: string };
const conversationParams = new ZodValidationPipe(ConversationParamsSchema);
type CheckpointParams = ConversationParams & { checkpointId: string };
const checkpointParams = new ZodValidationPipe(CheckpointParamsSchema);
const conversationRunParams = new ZodValidationPipe(
  ConversationParamsSchema.extend({ runId: IdSchema }).strict(),
);
type ConversationRunParams = ConversationParams & { runId: string };

/** Agents (saved recipes), their runs, and "Ask your studio". Every decision is the service's. */
@Controller()
export class AgentsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(AGENTS) private readonly agents: AgentsService,
    @Inject(LIVE_EVENTS) private readonly live: LiveEvents,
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
    const agent = await this.agents.create(ctx, body, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
    return { agent };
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
    const agent = await this.agents.update(ctx, params.agentId, body, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
    return { agent };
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
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
  }

  @Post('orgs/:orgId/agents/:agentId/runs')
  @HttpCode(202)
  @RouteConfig({ rateLimit: aiRateLimit })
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
  @RouteConfig({ rateLimit: aiRateLimit })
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

  // ───────────── Conversations ─────────────

  @Get('orgs/:orgId/conversations')
  async listConversations(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(new ZodValidationPipe(ConversationListQuerySchema)) query: ConversationListQuery,
  ): Promise<{ items: ConversationSummaryDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.agents.listConversations(ctx, query) };
  }

  @Post('orgs/:orgId/conversations')
  @HttpCode(202)
  @RouteConfig({ rateLimit: aiRateLimit })
  async startConversation(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(StartConversationRequestSchema)) body: StartConversationRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ conversation: ConversationDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { conversation: await this.agents.startConversation(ctx, body, meta) };
  }

  @Post('orgs/:orgId/docs/generate')
  @HttpCode(202)
  @RouteConfig({ rateLimit: aiRateLimit })
  async generateDoc(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(GenerateDocRequestSchema)) body: GenerateDocRequest,
    @Meta() meta: RequestMeta,
  ): Promise<GenerateDocResponseDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.agents.generateDoc(ctx, body, meta);
  }

  @Get('orgs/:orgId/conversations/:conversationId')
  async getConversation(
    @Auth() auth: RequestAuth,
    @Param(conversationParams) params: ConversationParams,
  ): Promise<{ conversation: ConversationDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { conversation: await this.agents.getConversation(ctx, params.conversationId) };
  }

  @Post('orgs/:orgId/conversations/:conversationId/messages')
  @HttpCode(202)
  @RouteConfig({ rateLimit: aiRateLimit })
  async sendMessage(
    @Auth() auth: RequestAuth,
    @Param(conversationParams) params: ConversationParams,
    @Body(new ZodValidationPipe(SendMessageRequestSchema)) body: SendMessageRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ conversation: ConversationDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      conversation: await this.agents.sendMessage(ctx, params.conversationId, body, meta),
    };
  }

  @Put('orgs/:orgId/conversations/:conversationId/runs/:runId/rating')
  async rateAnswer(
    @Auth() auth: RequestAuth,
    @Param(conversationRunParams) params: ConversationRunParams,
    @Body(new ZodValidationPipe(RateAnswerRequestSchema)) body: RateAnswerRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ conversation: ConversationDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      conversation: await this.agents.rateAnswer(
        ctx,
        params.conversationId,
        params.runId,
        body,
        meta,
      ),
    };
  }

  @Patch('orgs/:orgId/conversations/:conversationId')
  async updateConversation(
    @Auth() auth: RequestAuth,
    @Param(conversationParams) params: ConversationParams,
    @Body(new ZodValidationPipe(UpdateConversationRequestSchema)) body: UpdateConversationRequest,
  ): Promise<{ conversation: ConversationDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      conversation: await this.agents.updateConversation(ctx, params.conversationId, body),
    };
  }

  @Delete('orgs/:orgId/conversations/:conversationId')
  @HttpCode(204)
  async deleteConversation(
    @Auth() auth: RequestAuth,
    @Param(conversationParams) params: ConversationParams,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.agents.deleteConversation(ctx, params.conversationId, meta);
  }

  @Post('orgs/:orgId/conversations/:conversationId/checkpoints')
  async createCheckpoint(
    @Auth() auth: RequestAuth,
    @Param(conversationParams) params: ConversationParams,
    @Body(new ZodValidationPipe(CreateCheckpointRequestSchema)) body: CreateCheckpointRequest,
  ): Promise<{ conversation: ConversationDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      conversation: await this.agents.createCheckpoint(ctx, params.conversationId, body),
    };
  }

  @Post('orgs/:orgId/conversations/:conversationId/checkpoints/:checkpointId/restore')
  async restoreCheckpoint(
    @Auth() auth: RequestAuth,
    @Param(checkpointParams) params: CheckpointParams,
    @Meta() meta: RequestMeta,
  ): Promise<{ conversation: ConversationDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      conversation: await this.agents.restoreCheckpoint(
        ctx,
        params.conversationId,
        params.checkpointId,
        meta,
      ),
    };
  }

  @Delete('orgs/:orgId/conversations/:conversationId/checkpoints/:checkpointId')
  async deleteCheckpoint(
    @Auth() auth: RequestAuth,
    @Param(checkpointParams) params: CheckpointParams,
  ): Promise<{ conversation: ConversationDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      conversation: await this.agents.deleteCheckpoint(
        ctx,
        params.conversationId,
        params.checkpointId,
      ),
    };
  }

  /** The models members may pick for a conversation; only what this server is configured with. */
  @Get('orgs/:orgId/ai/models')
  async models(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<AiModelsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.agents.models(ctx);
  }
}
