import type { AgentsService } from '@luaflow/agents';
import type { RequestAuth } from '../../common/request-context.js';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  AgentParamsSchema,
  CreateStarterAgentRequestSchema,
  CreateTeamAgentRequestSchema,
  ProjectParamsSchema,
  type AgentBoardDto,
  type AgentActivityDto,
  PauseGameAgentsRequestSchema,
  PostBoardItemRequestSchema,
  TickPlanStepRequestSchema,
  type PauseGameAgentsRequest,
  type PostBoardItemRequest,
  type TickPlanStepRequest,
  type CreateStarterAgentRequest,
  OrgParamsSchema,
  UpdateTeamAgentRequestSchema,
  type AgentTeamDto,
  type CreateTeamAgentRequest,
  type OpenAgentChatResponse,
  type UpdateTeamAgentRequest,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { Auth, Meta } from '../../common/decorators.js';
import { AGENTS, ORGS, LIVE_EVENTS } from '../../common/tokens.js';
import type { LiveEvents } from '../../common/live-events.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const agentParams = new ZodValidationPipe(AgentParamsSchema);
const projectParams = new ZodValidationPipe(ProjectParamsSchema);
type AgentParams = { orgId: string; agentId: string };

/** The Agents page: the team list, chats with one Agent, and "Stop all Agents". */
@Controller()
export class AgentTeamController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(AGENTS) private readonly agents: AgentsService,
    @Inject(LIVE_EVENTS) private readonly live: LiveEvents,
  ) {}

  @Get('orgs/:orgId/agent-team')
  async team(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Meta() meta: RequestMeta,
  ): Promise<AgentTeamDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.agents.team(ctx, meta);
  }

  @Post('orgs/:orgId/agent-team/agents')
  async create(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateTeamAgentRequestSchema)) body: CreateTeamAgentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ id: string }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const created = await this.agents.createTeamAgent(ctx, body, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
    return created;
  }

  /** Add a starter-role Agent (Stats analyst, Structure scout, Retention, Monetization) to a game. */
  @Post('orgs/:orgId/agent-team/starter')
  async createStarter(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateStarterAgentRequestSchema)) body: CreateStarterAgentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ id: string; created: boolean }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const created = await this.agents.createStarterAgent(ctx, body, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
    return created;
  }

  /** A game's shared board and Brain's newest Today / Tomorrow plan. */
  @Get('orgs/:orgId/agent-team/board/:projectId')
  async board(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<AgentBoardDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.agents.gameBoard(ctx, params.projectId);
  }

  /** A member's post, ask or close on a game's board. */
  @Post('orgs/:orgId/agent-team/board/:projectId/items')
  async postBoard(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(PostBoardItemRequestSchema)) body: PostBoardItemRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ id: string | null }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const result = await this.agents.postBoardItem(ctx, params.projectId, body, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
    return result;
  }

  /** Tick a step of the newest day summary done (or not). */
  @Post('orgs/:orgId/agent-team/board/:projectId/plan/tick')
  @HttpCode(204)
  async tickStep(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(TickPlanStepRequestSchema)) body: TickPlanStepRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.agents.tickPlanStep(ctx, params.projectId, body, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
  }

  /** Pause or resume every starter Agent on one game. */
  @Post('orgs/:orgId/agent-team/board/:projectId/pause')
  async pauseGame(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(PauseGameAgentsRequestSchema)) body: PauseGameAgentsRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ changed: number }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const result = await this.agents.pauseGameAgents(ctx, params.projectId, body.paused, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
    return result;
  }

  /** What one Agent has been doing: runs, tools, board posts and messages with other Agents. */
  @Get('orgs/:orgId/agent-team/agents/:agentId/activity')
  async activity(
    @Auth() auth: RequestAuth,
    @Param(agentParams) params: AgentParams,
  ): Promise<AgentActivityDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.agents.agentActivity(ctx, params.agentId);
  }

  @Patch('orgs/:orgId/agent-team/agents/:agentId')
  @HttpCode(204)
  async update(
    @Auth() auth: RequestAuth,
    @Param(agentParams) params: AgentParams,
    @Body(new ZodValidationPipe(UpdateTeamAgentRequestSchema)) body: UpdateTeamAgentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.agents.updateTeamAgent(ctx, params.agentId, body, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
  }

  @Post('orgs/:orgId/agent-team/agents/:agentId/chat')
  async openChat(
    @Auth() auth: RequestAuth,
    @Param(agentParams) params: AgentParams,
  ): Promise<OpenAgentChatResponse> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.agents.openAgentChat(ctx, params.agentId);
  }

  @Post('orgs/:orgId/agent-team/stop')
  @HttpCode(204)
  async stopAll(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.agents.stopAll(ctx, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
  }

  @Post('orgs/:orgId/agent-team/resume')
  @HttpCode(204)
  async resumeAll(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.agents.resumeAll(ctx, meta);
    this.live.publishOrg(ctx.org.id, { kind: 'agents' });
  }
}
