import type { RequestMeta } from '@luaflow/audit-log';
import {
  AuditRunParamsSchema,
  AuditUploadQuerySchema,
  CreateProjectRequestSchema,
  isPlaceholderGameName,
  FindingListQuerySchema,
  FindingParamsSchema,
  FindingTransitionRequestSchema,
  MAX_UPLOAD_BYTES,
  OrgParamsSchema,
  ProjectParamsSchema,
  UpdateProjectRequestSchema,
  type AddableExperienceDto,
  type AiReviewOverviewDto,
  type AuditReportDto,
  type AuditRunDto,
  type AuditUploadQuery,
  type CreateProjectRequest,
  type GameAllowanceDto,
  type FindingDto,
  type FindingListQuery,
  type FindingTransitionRequest,
  type GuardianTrendDto,
  type ProjectDto,
  type ProjectsLiveResponse,
  type UpdateProjectRequest,
} from '@luaflow/contracts';
import { GRANTED_ALL_SCOPE, type ConnectionsService } from '@luaflow/connections';
import type { OrgsService } from '@luaflow/orgs';
import type { AuditsService, ProjectsService } from '@luaflow/projects';
import type { ReviewService } from '@luaflow/review';
import type { LiveGame, LiveStatsService } from '@luaflow/site';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { readUploadStream } from '../../common/read-upload.js';
import { AUDITS, CONNECTIONS, LIVE_STATS, ORGS, PROJECTS, REVIEWS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);

/** Upload route rate limit: audits are CPU work, so keep bursts small. */
export const auditUploadRateLimit = { max: 20, timeWindow: '1 minute' };

@Controller('orgs/:orgId')
export class ProjectsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(PROJECTS) private readonly projects: ProjectsService,
    @Inject(AUDITS) private readonly audits: AuditsService,
    @Inject(REVIEWS) private readonly reviews: ReviewService,
    @Inject(LIVE_STATS) private readonly liveStats: LiveStatsService | null,
    @Inject(CONNECTIONS) private readonly connections: ConnectionsService,
  ) {}

  @Get('projects')
  async list(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<{ items: ProjectDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.projects.list(ctx) };
  }

  /** Whether another game fits the plan, for the connect step's upgrade prompt. */
  @Get('projects/allowance')
  async allowance(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<GameAllowanceDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.projects.gameAllowance(ctx);
  }

  /**
   * Games the studio's Roblox connections can read that are not experiences yet. Needs both
   * adding experiences and reading connections.
   */
  @Get('projects/addable')
  async addable(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<{ items: AddableExperienceDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.orgs.assertAllowed(ctx, 'project.create');
    const [connections, projects] = await Promise.all([
      this.connections.list(ctx),
      this.projects.list(ctx),
    ]);
    const known = new Set(
      projects
        .filter((project) => project.status === 'ACTIVE')
        .map((project) => project.robloxUniverseId)
        .filter(Boolean),
    );
    // Archived games the connection can read come back as "Restore" instead of "Add".
    const archived = new Map(
      projects
        .filter((project) => project.status === 'ARCHIVED' && project.robloxUniverseId)
        .map((project) => [project.robloxUniverseId ?? '', project.id]),
    );
    const via = new Map<string, string>();
    for (const connection of connections) {
      if (connection.status !== 'ACTIVE' && connection.status !== 'DEGRADED') continue;
      const name = connection.robloxOwner?.name
        ? `@${connection.robloxOwner.name}`
        : connection.label;
      const universes = connection.scopes.flatMap((scope) =>
        scope.universeId ? [scope.universeId] : [],
      );
      // An "all" grant lists no games: ask Roblox what the account (and its groups) own.
      if (connection.scopes.some((scope) => scope.scope === GRANTED_ALL_SCOPE)) {
        universes.push(...(await this.connections.universesForAllGrant(ctx.org.id, connection.id)));
      }
      for (const universeId of universes) {
        if (!known.has(universeId) && !via.has(universeId)) via.set(universeId, name);
      }
    }
    const ids = [...via.keys()].slice(0, 50);
    const games =
      this.liveStats && ids.length ? await this.liveStats.lookup(ids) : new Map<string, LiveGame>();
    return {
      items: ids.map((universeId) => {
        const game = games.get(universeId);
        return {
          universeId,
          name: game?.name ?? null,
          iconUrl: game?.iconUrl ?? null,
          playing: game?.playing ?? null,
          via: via.get(universeId) ?? '',
          archivedProjectId: archived.get(universeId) ?? null,
        };
      }),
    };
  }

  /** Public Roblox numbers (players now, visits, picture) for the workspace's linked experiences. */
  @Get('projects/live')
  async live(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<ProjectsLiveResponse> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const linked = (await this.projects.list(ctx)).filter(
      (project) => project.status === 'ACTIVE' && project.robloxUniverseId,
    );
    const games = this.liveStats
      ? await this.liveStats.lookup(linked.map((project) => project.robloxUniverseId ?? ''))
      : new Map<string, LiveGame>();
    return {
      isDemo: this.liveStats?.isDemo ?? false,
      fetchedAt: new Date().toISOString(),
      items: linked.map((project) => {
        const universeId = project.robloxUniverseId ?? '';
        const game = games.get(universeId);
        return {
          projectId: project.id,
          playing: game?.playing ?? null,
          visits: game?.visits ?? null,
          favorites: game?.favorites ?? null,
          likeRatio: game?.likeRatio ?? null,
          thumbnailUrl: game?.thumbnailUrl ?? null,
          iconUrl: game?.iconUrl ?? null,
          name: game?.name ?? null,
          url: game
            ? `https://www.roblox.com/games/${game.rootPlaceId}`
            : `https://www.roblox.com/games/start?universeId=${universeId}`,
        };
      }),
    };
  }

  @Get('audit-runs')
  async recentRuns(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<{ items: AuditRunDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.audits.listRecentRuns(ctx, 50) };
  }

  @Post('projects')
  async create(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateProjectRequestSchema)) body: CreateProjectRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ project: ProjectDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    // "Universe <id>" is what the site sends when Roblox did not say the name; ask again.
    const universeId = body.robloxUniverseId ?? null;
    if (universeId && this.liveStats && isPlaceholderGameName(body.name, universeId)) {
      const game = (await this.liveStats.lookup([universeId])).get(universeId);
      if (game?.name.trim()) body = { ...body, name: game.name.trim().slice(0, 100) };
    }
    return { project: await this.projects.create(ctx, body, meta) };
  }

  @Get('projects/:projectId')
  async get(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<{ project: ProjectDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { project: await this.projects.get(ctx, params.projectId) };
  }

  @Patch('projects/:projectId')
  async update(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(UpdateProjectRequestSchema)) body: UpdateProjectRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ project: ProjectDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { project: await this.projects.update(ctx, params.projectId, body, meta) };
  }

  /** Brings an archived game back to the studio's lists. Same permission as archiving. */
  @Post('projects/:projectId/restore')
  @HttpCode(200)
  async restore(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ project: ProjectDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      project: await this.projects.update(ctx, params.projectId, { status: 'ACTIVE' }, meta),
    };
  }

  /**
   * Upload body is the raw file (`application/octet-stream`). For `luau-bundle` the raw body is
   * the JSON produced by the web app from a selected folder.
   */
  @Post('projects/:projectId/audit-runs/upload')
  @HttpCode(201)
  @RouteConfig({ rateLimit: auditUploadRateLimit })
  async upload(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Query(new ZodValidationPipe(AuditUploadQuerySchema)) query: AuditUploadQuery,
    @Req() request: FastifyRequest,
    @Meta() meta: RequestMeta,
  ): Promise<AuditReportDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const body = await readUploadStream(request.body, MAX_UPLOAD_BYTES);
    return this.audits.runUpload(ctx, params.projectId, { ...query, body }, meta);
  }

  @Get('projects/:projectId/audit-runs')
  async runs(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<{ items: AuditRunDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.audits.listRuns(ctx, params.projectId) };
  }

  @Get('projects/:projectId/guardian-trend')
  async guardianTrend(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<GuardianTrendDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.audits.trend(ctx, params.projectId);
  }

  @Get('projects/:projectId/audit-runs/:auditRunId')
  async report(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(AuditRunParamsSchema))
    params: { orgId: string; projectId: string; auditRunId: string },
  ): Promise<AuditReportDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.audits.getReport(ctx, params.projectId, params.auditRunId);
  }

  @Get('projects/:projectId/audit-runs/:auditRunId/ai-review')
  async aiReview(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(AuditRunParamsSchema))
    params: { orgId: string; projectId: string; auditRunId: string },
  ): Promise<AiReviewOverviewDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.reviews.overview(ctx, params.projectId, params.auditRunId);
  }

  /** Whether AI review can be asked for, and how many this month. */
  @Get('ai-review')
  async aiReviewUsage(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<{
    available: boolean;
    used: number;
    limit: number;
    freeAudit: { remaining: number; granted: number };
  }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.reviews.usage(ctx);
  }

  @Get('projects/:projectId/findings')
  async findings(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Query(new ZodValidationPipe(FindingListQuerySchema)) query: FindingListQuery,
  ): Promise<{ items: FindingDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.audits.listFindings(ctx, params.projectId, query) };
  }

  @Post('findings/:findingId/transitions')
  @HttpCode(200)
  async transition(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(FindingParamsSchema)) params: { orgId: string; findingId: string },
    @Body(new ZodValidationPipe(FindingTransitionRequestSchema)) body: FindingTransitionRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ finding: FindingDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { finding: await this.audits.transitionFinding(ctx, params.findingId, body, meta) };
  }
}
