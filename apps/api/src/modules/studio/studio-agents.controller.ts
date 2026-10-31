import type { AgentsService } from '@luaflow/agents';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  StudioAgentParamsSchema,
  StudioAgentPatchSchema,
  type AgentTeamDto,
  type StudioAgentMessageDto,
  type StudioAgentPatch,
} from '@luaflow/contracts';
import {
  PLUGIN_VERSION_HEADER,
  type StudioLinkService,
  type StudioPrincipal,
} from '@luaflow/studio';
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
  Req,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { Meta, Public } from '../../common/decorators.js';
import { perBearerKey } from '../../common/rate-limits.js';
import { AGENTS, STUDIO } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const agentParams = new ZodValidationPipe(StudioAgentParamsSchema);
/** The plugin shows the latest lines only; the full chat is on the website. */
const MESSAGES = 30;
const TEXT_CHARS = 600;
const manageLimit = { rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perBearerKey } };

/**
 * The plugin's Agents list: the studio's Agents, what each is doing, and on/off, remove and
 * "Stop all". The studio comes from the plugin's token, never from the request, and every
 * change goes through the same `agent.manage` check as the Agents page.
 */
@Controller()
export class StudioAgentsController {
  constructor(
    @Inject(STUDIO) private readonly studio: StudioLinkService,
    @Inject(AGENTS) private readonly agents: AgentsService,
  ) {}

  private principal(request: FastifyRequest): Promise<StudioPrincipal> {
    const header = request.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice(7).trim()
        : undefined;
    const reported = request.headers[PLUGIN_VERSION_HEADER];
    return this.studio.authenticate(token, typeof reported === 'string' ? reported : undefined);
  }

  @Public()
  @Get('studio/agent-team')
  async team(@Req() request: FastifyRequest, @Meta() meta: RequestMeta): Promise<AgentTeamDto> {
    const { ctx } = await this.principal(request);
    return this.agents.team(ctx, meta);
  }

  /** The member's own chat with one Agent: the latest lines, each with who sent it. */
  @Public()
  @Get('studio/agent-team/agents/:agentId/messages')
  async messages(
    @Req() request: FastifyRequest,
    @Param(agentParams) params: { agentId: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ messages: StudioAgentMessageDto[] }> {
    const { ctx } = await this.principal(request);
    const team = await this.agents.team(ctx, meta);
    const agent = team.agents.find((item) => item.id === params.agentId);
    if (!agent) throw new AppError('not_found', 'Agent not found.');
    if (!agent.conversationId) return { messages: [] };
    const chat = await this.agents.getConversation(ctx, agent.conversationId);
    return {
      messages: chat.messages
        .filter((message) => !message.rewound)
        .slice(-MESSAGES)
        .map((message) => {
          const fromYou = message.role === 'USER' && message.sender === null;
          return {
            id: message.id,
            from: message.sender?.name ?? (message.role === 'ASSISTANT' ? agent.name : 'you'),
            fromYou,
            text:
              message.text.length > TEXT_CHARS
                ? `${message.text.slice(0, TEXT_CHARS - 1)}…`
                : message.text,
            at: message.createdAt,
          };
        }),
    };
  }

  @Public()
  @Patch('studio/agent-team/agents/:agentId')
  @HttpCode(204)
  @RouteConfig(manageLimit)
  async update(
    @Req() request: FastifyRequest,
    @Param(agentParams) params: { agentId: string },
    @Body(new ZodValidationPipe(StudioAgentPatchSchema)) body: StudioAgentPatch,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const { ctx } = await this.principal(request);
    await this.agents.updateTeamAgent(ctx, params.agentId, { enabled: body.enabled }, meta);
  }

  @Public()
  @Delete('studio/agent-team/agents/:agentId')
  @HttpCode(204)
  @RouteConfig(manageLimit)
  async remove(
    @Req() request: FastifyRequest,
    @Param(agentParams) params: { agentId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const { ctx } = await this.principal(request);
    await this.agents.remove(ctx, params.agentId, meta);
  }

  @Public()
  @Post('studio/agent-team/stop')
  @HttpCode(204)
  @RouteConfig(manageLimit)
  async stopAll(@Req() request: FastifyRequest, @Meta() meta: RequestMeta): Promise<void> {
    const { ctx } = await this.principal(request);
    await this.agents.stopAll(ctx, meta);
  }

  @Public()
  @Post('studio/agent-team/resume')
  @HttpCode(204)
  @RouteConfig(manageLimit)
  async resumeAll(@Req() request: FastifyRequest, @Meta() meta: RequestMeta): Promise<void> {
    const { ctx } = await this.principal(request);
    await this.agents.resumeAll(ctx, meta);
  }
}
