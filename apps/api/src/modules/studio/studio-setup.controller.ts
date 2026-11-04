import type {
  AnalyticsQueryService,
  ExperimentsService,
  SavedAnalysesService,
  SdkService,
} from '@luaflow/analytics';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  SaveExperimentRequestSchema,
  SaveSetupFunnelSchema,
  SetupSignalsSchema,
  StudioActivitySchema,
  StudioFunnelSetupQuerySchema,
  StudioSnapshotSchema,
  funnelSetupStatus,
  journeyDefinition,
  planFunnelSetup,
  setupFunnelDefinition,
  type FunnelSetupPlanDto,
  type SaveExperimentRequest,
  type SaveSetupFunnel,
  type SetupFunnelSavedDto,
  type SetupFunnelStatusDto,
  type StudioActivity,
  type StudioExperimentSummaryDto,
  type StudioFunnelSetupQuery,
  type ExperimentResultsDto,
} from '@luaflow/contracts';
import type { StudioModulesService } from '@luaflow/orgs';
import type { ProjectsService } from '@luaflow/projects';
import {
  PLUGIN_VERSION_HEADER,
  type StudioLinkService,
  type StudioPrincipal,
} from '@luaflow/studio';
import { z } from 'zod';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { Meta, Public } from '../../common/decorators.js';
import type { LiveEvents } from '../../common/live-events.js';
import { perBearerKey } from '../../common/rate-limits.js';
import {
  ANALYTICS_QUERY,
  ANALYTICS_SAVED,
  ANALYTICS_SDK,
  LIVE_EVENTS,
  PROJECTS,
  STUDIO,
  STUDIO_EXPERIMENTS,
  STUDIO_MODULES_SERVICE,
} from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { buildSetupGuide, projectForUniverse, type GuideResult } from './setup-guide.js';
import { snapshotBody } from './studio.controller.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const StudioExperimentParamsSchema = z.object({ experimentId: z.uuid() }).strict();
/** Only starting and stopping: scheduling, cancelling and archiving stay on the website. */
const StudioExperimentTransitionSchema = z.object({ action: z.enum(['start', 'stop']) }).strict();
const STATUS_DAYS = 7;

/**
 * Plugin routes for setting up growth tracking from Studio: the starter funnel (plan from the
 * open place's scripts, save it on the dashboard, watch for first events) and A/B tests. The
 * server only plans and saves dashboard items; edits to the place happen in Studio after the
 * person approves them there.
 */
@Controller('studio')
export class StudioSetupController {
  constructor(
    @Inject(STUDIO) private readonly studio: StudioLinkService,
    @Inject(ANALYTICS_SAVED) private readonly saved: SavedAnalysesService,
    @Inject(ANALYTICS_QUERY) private readonly query: AnalyticsQueryService,
    @Inject(STUDIO_EXPERIMENTS) private readonly experiments: ExperimentsService,
    @Inject(LIVE_EVENTS) private readonly live: LiveEvents,
    @Inject(PROJECTS) private readonly projects: ProjectsService,
    @Inject(ANALYTICS_SDK) private readonly sdk: SdkService,
    @Inject(STUDIO_MODULES_SERVICE) private readonly modules: StudioModulesService,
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

  /** A/B test routes: refused with `module_disabled` while the studio has the module off. */
  private async experimentsPrincipal(request: FastifyRequest): Promise<StudioPrincipal> {
    const principal = await this.principal(request);
    await this.modules.assertEnabled(principal.ctx.org.id, 'experiments');
    return principal;
  }

  /**
   * The guided setup for the open game: connected, plan room, SDK, funnels, A/B tests. Pass the
   * open place's universeId; a game other than the linked experience counts as connected only
   * when it is one of the member's games.
   */
  @Public()
  @Get('setup-guide')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async setupGuide(
    @Req() request: FastifyRequest,
    @Query(
      new ZodValidationPipe(
        z
          .object({
            universeId: z
              .string()
              .regex(/^\d{1,19}$/)
              .optional(),
            /** The SDK version in the open place, read by the plugin (older plugins send none). */
            sdkVersion: z
              .string()
              .regex(/^\d{1,4}\.\d{1,4}\.\d{1,6}$/)
              .optional(),
          })
          .strict(),
      ),
    )
    query: { universeId?: string; sdkVersion?: string },
  ): Promise<GuideResult> {
    const { ctx, project } = await this.principal(request);
    const linked = await this.projects.get(ctx, project.id);
    const open =
      !query.universeId || query.universeId === '0' || linked.robloxUniverseId === query.universeId
        ? linked
        : await projectForUniverse(this.projects, ctx, query.universeId);
    return buildSetupGuide(
      { projects: this.projects, sdk: this.sdk, saved: this.saved, experiments: this.experiments },
      ctx,
      open,
      query.sdkVersion ?? null,
    );
  }

  /** Body: the snapshot JSON, as for checks. Script text is read as data, never run. */
  @Public()
  @Post('funnel-setup/plan')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async plan(
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(StudioFunnelSetupQuerySchema)) query: StudioFunnelSetupQuery,
  ): Promise<{ plan: FunnelSetupPlanDto }> {
    await this.principal(request);
    const body = await snapshotBody(request);
    let json: unknown;
    try {
      json = JSON.parse(body.toString('utf8'));
    } catch {
      throw new AppError('validation_failed', 'The snapshot from Studio could not be read.');
    }
    const snapshot = StudioSnapshotSchema.safeParse(json);
    if (!snapshot.success) {
      throw new AppError(
        'validation_failed',
        'The snapshot from Studio is not in the expected format. Update the shipLua plugin.',
      );
    }
    const signals = SetupSignalsSchema.parse({
      pluginConnected: true,
      fileSync: query.fileSync ?? 'none',
      wally: query.wally === '1',
      agentConnected: query.agent === '1',
    });
    return {
      plan: planFunnelSetup({
        scripts: snapshot.data.scripts,
        signals,
        published: query.published !== '0',
      }),
    };
  }

  /** Creates the dashboard funnel, or updates the one with the same name. */
  @Public()
  @Post('funnel-setup/funnel')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async saveFunnel(
    @Req() request: FastifyRequest,
    @Body(new ZodValidationPipe(SaveSetupFunnelSchema)) body: SaveSetupFunnel,
  ): Promise<SetupFunnelSavedDto> {
    const principal = await this.principal(request);
    const { ctx, project } = principal;
    const definition = setupFunnelDefinition(body.steps);
    const { analysis, created } = await this.saved.upsertStudioFunnel(
      ctx,
      project.id,
      body.name,
      definition,
    );
    this.live.publish(ctx.org.id, project.id, {
      kind: 'funnel',
      detail: 'Funnel saved from Studio',
    });
    return {
      analysisId: analysis.id,
      name: analysis.name,
      created,
      definition,
      dashboardUrl: `${this.studio.link(principal).dashboardUrl}/funnels`,
    };
  }

  /** Players per step over the last week: "waiting" until the first step has been seen. */
  @Public()
  @Get('funnel-setup/status')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async status(@Req() request: FastifyRequest): Promise<SetupFunnelStatusDto> {
    const { ctx, project } = await this.principal(request);
    const now = Date.now();
    const day = (time: number) => new Date(time).toISOString().slice(0, 10);
    const result = await this.query.funnel(ctx, project.id, {
      definition: journeyDefinition(),
      from: day(now - STATUS_DAYS * DAY_MS),
      to: day(now),
      split: 'none',
    });
    return funnelSetupStatus(result);
  }

  @Public()
  @Get('experiments')
  async listExperiments(
    @Req() request: FastifyRequest,
  ): Promise<{ items: StudioExperimentSummaryDto[] }> {
    const { ctx, project } = await this.experimentsPrincipal(request);
    const items = await this.experiments.list(ctx, project.id, { status: 'ALL' });
    return {
      items: items
        .filter((item) => item.status !== 'ARCHIVED')
        .slice(0, 20)
        .map((item) => ({
          id: item.id,
          key: item.key,
          name: item.name,
          status: item.status,
          variants: item.variants.map(({ key, name, allocation }) => ({ key, name, allocation })),
        })),
    };
  }

  /** A DRAFT test; starting it, which changes what players get, stays on the website. */
  @Public()
  @Post('experiments')
  @HttpCode(201)
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async createExperiment(
    @Req() request: FastifyRequest,
    @Body(new ZodValidationPipe(SaveExperimentRequestSchema)) body: SaveExperimentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ experiment: StudioExperimentSummaryDto; dashboardUrl: string }> {
    const principal = await this.experimentsPrincipal(request);
    const { ctx, project } = principal;
    const item = await this.experiments.create(ctx, project.id, body, meta);
    this.live.publish(ctx.org.id, project.id, {
      kind: 'experiment',
      detail: 'A/B test drafted in Studio',
    });
    return {
      experiment: {
        id: item.id,
        key: item.key,
        name: item.name,
        status: item.status,
        variants: item.variants.map(({ key, name, allocation }) => ({ key, name, allocation })),
      },
      dashboardUrl: `${this.studio.link(principal).dashboardUrl}/experiments/${item.id}`,
    };
  }

  /** Results of one test in the linked game: lift, p-values, sample ratio check, verdict. */
  @Public()
  @Get('experiments/:experimentId/results')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async experimentResults(
    @Req() request: FastifyRequest,
    @Param(new ZodValidationPipe(StudioExperimentParamsSchema)) params: { experimentId: string },
  ): Promise<ExperimentResultsDto> {
    const { ctx, project } = await this.experimentsPrincipal(request);
    return this.experiments.results(ctx, project.id, params.experimentId);
  }

  /**
   * Start or stop a test from Studio after the person confirms it in the panel. Same rule as the
   * website: only roles with release rights (`experiment.launch`), audited by the service.
   */
  @Public()
  @Post('experiments/:experimentId/transition')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async transitionExperiment(
    @Req() request: FastifyRequest,
    @Param(new ZodValidationPipe(StudioExperimentParamsSchema)) params: { experimentId: string },
    @Body(new ZodValidationPipe(StudioExperimentTransitionSchema))
    body: { action: 'start' | 'stop' },
    @Meta() meta: RequestMeta,
  ): Promise<{ experiment: StudioExperimentSummaryDto }> {
    const { ctx, project } = await this.experimentsPrincipal(request);
    const item = await this.experiments.transition(
      ctx,
      project.id,
      params.experimentId,
      { action: body.action, note: 'From the Studio plugin' },
      meta,
    );
    this.live.publish(ctx.org.id, project.id, {
      kind: 'experiment',
      detail:
        body.action === 'start' ? 'A/B test started from Studio' : 'A/B test stopped from Studio',
    });
    return {
      experiment: {
        id: item.id,
        key: item.key,
        name: item.name,
        status: item.status,
        variants: item.variants.map(({ key, name, allocation }) => ({ key, name, allocation })),
      },
    };
  }

  /** The plugin changed the open place; open dashboards for this game refresh. */
  @Public()
  @Post('activity')
  @HttpCode(204)
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async activity(
    @Req() request: FastifyRequest,
    @Body(new ZodValidationPipe(StudioActivitySchema)) body: StudioActivity,
  ): Promise<void> {
    const { ctx, project } = await this.principal(request);
    const detail =
      body.kind === 'sdk_installed'
        ? 'shipLua SDK added in Studio'
        : body.kind === 'funnel_code_applied'
          ? 'Funnel tracking added in Studio'
          : `${body.count} ${body.count === 1 ? 'change' : 'changes'} applied in Studio`;
    this.live.publish(ctx.org.id, project.id, { kind: 'studio', detail });
  }
}
