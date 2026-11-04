import type { ExperimentsService, TransitionAction } from '@luaflow/analytics';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  ExperimentDecisionRequestSchema,
  ExperimentListQuerySchema,
  ExperimentParamsSchema,
  ExperimentPlanRequestSchema,
  ExperimentTransitionRequestSchema,
  ProjectParamsSchema,
  SaveExperimentRequestSchema,
  type ExperimentDto,
  type ExperimentPlanDto,
  type ExperimentPlanRequest,
  type ExperimentResultsDto,
  type ExperimentStatusDto,
  type SaveExperimentRequest,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta } from '../../common/decorators.js';
import { RequiresModule } from '../../common/module.guard.js';
import type { RequestAuth } from '../../common/request-context.js';
import { EXPERIMENTS, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { WRITE_LIMIT } from './limits.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const experimentParams = new ZodValidationPipe(ExperimentParamsSchema);
const saveBody = new ZodValidationPipe(SaveExperimentRequestSchema);

type ProjectParams = { orgId: string; projectId: string };
type ExperimentParams = ProjectParams & { experimentId: string };

@RequiresModule('experiments')
@Controller('orgs/:orgId/projects/:projectId/experiments')
export class ExperimentsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(EXPERIMENTS) private readonly experiments: ExperimentsService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Query(new ZodValidationPipe(ExperimentListQuerySchema))
    query: { status: ExperimentStatusDto | 'ALL'; q?: string },
  ): Promise<{ items: ExperimentDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.experiments.list(ctx, params.projectId, query) };
  }

  @Post()
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async create(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(saveBody) body: SaveExperimentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ experiment: ExperimentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { experiment: await this.experiments.create(ctx, params.projectId, body, meta) };
  }

  /** Players and days a test would need, from recent traffic. Read-only, so POST only for the body. */
  @Post('plan')
  @HttpCode(200)
  async plan(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(ExperimentPlanRequestSchema)) body: ExperimentPlanRequest,
  ): Promise<ExperimentPlanDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.experiments.plan(ctx, params.projectId, body);
  }

  @Get(':experimentId')
  async get(
    @Auth() auth: RequestAuth,
    @Param(experimentParams) params: ExperimentParams,
  ): Promise<{ experiment: ExperimentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      experiment: await this.experiments.get(ctx, params.projectId, params.experimentId),
    };
  }

  @Put(':experimentId')
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async update(
    @Auth() auth: RequestAuth,
    @Param(experimentParams) params: ExperimentParams,
    @Body(saveBody) body: SaveExperimentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ experiment: ExperimentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      experiment: await this.experiments.update(
        ctx,
        params.projectId,
        params.experimentId,
        body,
        meta,
      ),
    };
  }

  /** Schedule, start, stop, cancel or archive: human-only (`experiment.launch`), audited. */
  @Post(':experimentId/transition')
  @HttpCode(200)
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async transition(
    @Auth() auth: RequestAuth,
    @Param(experimentParams) params: ExperimentParams,
    @Body(new ZodValidationPipe(ExperimentTransitionRequestSchema))
    body: { action: TransitionAction; note?: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ experiment: ExperimentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      experiment: await this.experiments.transition(
        ctx,
        params.projectId,
        params.experimentId,
        body,
        meta,
      ),
    };
  }

  @Post(':experimentId/decision')
  @HttpCode(200)
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async decide(
    @Auth() auth: RequestAuth,
    @Param(experimentParams) params: ExperimentParams,
    @Body(new ZodValidationPipe(ExperimentDecisionRequestSchema))
    body: {
      decision: 'SHIP_VARIANT' | 'KEEP_CONTROL' | 'INCONCLUSIVE';
      variantKey: string | null;
      note: string | null;
    },
    @Meta() meta: RequestMeta,
  ): Promise<{ experiment: ExperimentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      experiment: await this.experiments.decide(
        ctx,
        params.projectId,
        params.experimentId,
        body,
        meta,
      ),
    };
  }

  /** A person accepts an AI-drafted test; it then is an ordinary draft. */
  @Post(':experimentId/accept')
  @HttpCode(200)
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async accept(
    @Auth() auth: RequestAuth,
    @Param(experimentParams) params: ExperimentParams,
    @Meta() meta: RequestMeta,
  ): Promise<{ experiment: ExperimentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      experiment: await this.experiments.acceptProposal(
        ctx,
        params.projectId,
        params.experimentId,
        meta,
      ),
    };
  }

  /** Dismissing an AI-drafted test deletes it. */
  @Post(':experimentId/dismiss')
  @HttpCode(200)
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async dismiss(
    @Auth() auth: RequestAuth,
    @Param(experimentParams) params: ExperimentParams,
    @Meta() meta: RequestMeta,
  ): Promise<{ ok: true }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.experiments.dismissProposal(ctx, params.projectId, params.experimentId, meta);
    return { ok: true };
  }

  @Get(':experimentId/results')
  async results(
    @Auth() auth: RequestAuth,
    @Param(experimentParams) params: ExperimentParams,
  ): Promise<ExperimentResultsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.experiments.results(ctx, params.projectId, params.experimentId);
  }
}
