import type { AssistantService } from '@luaflow/assistant';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  AssistantRunParamsSchema,
  AssistantSettingsInputSchema,
  FeedbackImportSchema,
  FeedbackParamsSchema,
  GameProfileInputSchema,
  OrgParamsSchema,
  ProjectParamsSchema,
  RateAssistantRunSchema,
  StartAssistantRunSchema,
  type AssistantRunDto,
  type AssistantSettingsDto,
  type AssistantSettingsInput,
  type FeedbackImport,
  type FeedbackImportResult,
  type FeedbackItemDto,
  type GameProfileDto,
  type GameProfileInput,
  type StartAssistantRun,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta } from '../../common/decorators.js';
import { RequiresModule } from '../../common/module.guard.js';
import { aiRateLimit } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ASSISTANT, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const runParams = new ZodValidationPipe(AssistantRunParamsSchema);

type ProjectParams = { orgId: string; projectId: string };

@Controller()
export class AssistantController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(ASSISTANT) private readonly assistant: AssistantService,
  ) {}

  @Get('orgs/:orgId/assistant/settings')
  async settings(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ settings: AssistantSettingsDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { settings: await this.assistant.getSettings(ctx) };
  }

  @Put('orgs/:orgId/assistant/settings')
  async updateSettings(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(AssistantSettingsInputSchema)) body: AssistantSettingsInput,
    @Meta() meta: RequestMeta,
  ): Promise<{ settings: AssistantSettingsDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { settings: await this.assistant.updateSettings(ctx, body, meta) };
  }

  @Get('orgs/:orgId/assistant/runs')
  async recent(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ items: AssistantRunDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.assistant.recentRuns(ctx) };
  }

  @Get('orgs/:orgId/projects/:projectId/profile')
  async profile(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
  ): Promise<{ profile: GameProfileDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { profile: await this.assistant.getProfile(ctx, params.projectId) };
  }

  @Put('orgs/:orgId/projects/:projectId/profile')
  async updateProfile(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(GameProfileInputSchema)) body: GameProfileInput,
    @Meta() meta: RequestMeta,
  ): Promise<{ profile: GameProfileDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { profile: await this.assistant.updateProfile(ctx, params.projectId, body, meta) };
  }

  @RequiresModule('feedback')
  @Get('orgs/:orgId/projects/:projectId/feedback')
  async feedback(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
  ): Promise<{ items: FeedbackItemDto[]; total: number }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.assistant.listFeedback(ctx, params.projectId);
  }

  @RequiresModule('feedback')
  @Post('orgs/:orgId/projects/:projectId/feedback')
  async importFeedback(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(FeedbackImportSchema)) body: FeedbackImport,
    @Meta() meta: RequestMeta,
  ): Promise<FeedbackImportResult> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.assistant.importFeedback(ctx, params.projectId, body, meta);
  }

  @RequiresModule('feedback')
  @Delete('orgs/:orgId/projects/:projectId/feedback/:feedbackId')
  @HttpCode(204)
  async deleteFeedback(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(FeedbackParamsSchema))
    params: ProjectParams & { feedbackId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.assistant.deleteFeedback(ctx, params.projectId, params.feedbackId, meta);
  }

  @Get('orgs/:orgId/projects/:projectId/assistant/runs')
  async runs(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
  ): Promise<{ items: AssistantRunDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.assistant.listRuns(ctx, params.projectId) };
  }

  @Post('orgs/:orgId/projects/:projectId/assistant/runs')
  @HttpCode(202)
  @RouteConfig({ rateLimit: aiRateLimit })
  async start(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(StartAssistantRunSchema)) body: StartAssistantRun,
    @Meta() meta: RequestMeta,
  ): Promise<{ run: AssistantRunDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { run: await this.assistant.startRun(ctx, params.projectId, body, meta) };
  }

  @Get('orgs/:orgId/projects/:projectId/assistant/runs/:runId')
  async run(
    @Auth() auth: RequestAuth,
    @Param(runParams) params: ProjectParams & { runId: string },
  ): Promise<{ run: AssistantRunDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { run: await this.assistant.getRun(ctx, params.projectId, params.runId) };
  }

  @Put('orgs/:orgId/projects/:projectId/assistant/runs/:runId/rating')
  async rate(
    @Auth() auth: RequestAuth,
    @Param(runParams) params: ProjectParams & { runId: string },
    @Body(new ZodValidationPipe(RateAssistantRunSchema)) body: { rating: 1 | -1 | null },
  ): Promise<{ run: AssistantRunDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { run: await this.assistant.rateRun(ctx, params.projectId, params.runId, body.rating) };
  }
}
