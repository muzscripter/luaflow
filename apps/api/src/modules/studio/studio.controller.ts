import { gunzipSync } from 'node:zlib';
import type { AssistantService } from '@luaflow/assistant';
import type { FixService, ReviewService } from '@luaflow/review';
import { listFixSignals, type HealthService, type InsightsService } from '@luaflow/health';
import { parseStudioSnapshot, type SourceScript } from '@luaflow/guardian';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  StudioAuditQuerySchema,
  type StudioAuditQuery,
  AppError,
  ApproveStudioPairingSchema,
  AssistantRunParamsSchema,
  ClaimStudioPairingSchema,
  MAX_UPLOAD_BYTES,
  OrgParamsSchema,
  StartAssistantRunSchema,
  StartStudioPairingSchema,
  StudioCodeParamsSchema,
  StudioTokenParamsSchema,
  StudioTokenListQuerySchema,
  type StudioTokenListQuery,
  UpdateStudioPreferencesSchema,
  ReportStudioPlaceSchema,
  type ReportStudioPlace,
  type StudioPlaceStatusDto,
  type ApproveStudioPairing,
  type AssistantRunDto,
  StudioAuditRunParamsSchema,
  type AiReviewOverviewDto,
  type AuditReportDto,
  type FindingDto,
  type StartAssistantRun,
  type StartStudioPairing,
  type StudioLinkDto,
  type StudioPairingClaim,
  type NearbyStudioPairingDto,
  type StudioPairingInfo,
  type StudioPairingStarted,
  type StudioPreferencesDto,
  type UpdateStudioPreferences,
  type StudioTokenDto,
  StudioFixDecisionParamsSchema,
  StudioFixDecisionSchema,
  StudioFixParamsSchema,
  StudioFixQuerySchema,
  StudioSnapshotSchema,
  type FixSignalDto,
  type FixSuggestionDto,
  type StudioFixDecision,
  type StudioFixQuery,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import type { AuditsService, ExperienceCandidatesService } from '@luaflow/projects';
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
  Query,
  Req,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { aiRateLimit, perBearerKey } from '../../common/rate-limits.js';
import type { FastifyRequest } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { LiveEvents } from '../../common/live-events.js';
import type { RequestAuth } from '../../common/request-context.js';
import { readUploadStream } from '../../common/read-upload.js';
import {
  ASSISTANT,
  AUDITS,
  EXPERIENCE_CANDIDATES,
  FIXES,
  HEALTH,
  INSIGHTS,
  LIVE_EVENTS,
  ORGS,
  REVIEWS,
  STUDIO,
} from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { auditUploadRateLimit } from '../projects/projects.controller.js';

const codeParams = new ZodValidationPipe(StudioCodeParamsSchema);
const runIdParams = new ZodValidationPipe(AssistantRunParamsSchema.pick({ runId: true }));

/**
 * Routes for the Studio plugin (bearer token, no cookie, so no CSRF) and the website routes that
 * approve its sign-in codes and list connected Studios (session, as everywhere else).
 */
@Controller()
export class StudioController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(STUDIO) private readonly studio: StudioLinkService,
    @Inject(AUDITS) private readonly audits: AuditsService,
    @Inject(ASSISTANT) private readonly assistant: AssistantService,
    @Inject(REVIEWS) private readonly reviews: ReviewService,
    @Inject(EXPERIENCE_CANDIDATES) private readonly candidates: ExperienceCandidatesService,
    @Inject(FIXES) private readonly fixes: FixService,
    @Inject(HEALTH) private readonly health: HealthService,
    @Inject(INSIGHTS) private readonly insights: InsightsService,
    @Inject(LIVE_EVENTS) private readonly live: LiveEvents,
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

  // ───────────── Plugin: sign-in ─────────────

  @Public()
  @Post('studio/pairings')
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  start(
    @Body(new ZodValidationPipe(StartStudioPairingSchema)) body: StartStudioPairing,
    @Meta() meta: RequestMeta,
  ): Promise<StudioPairingStarted> {
    return this.studio.startPairing(body, meta);
  }

  @Public()
  @Post('studio/pairings/claim')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  claim(
    @Body(new ZodValidationPipe(ClaimStudioPairingSchema)) body: { deviceCode: string },
  ): Promise<StudioPairingClaim> {
    return this.studio.claimPairing(body.deviceCode);
  }

  @Public()
  @Get('studio/me')
  async me(@Req() request: FastifyRequest): Promise<{ link: StudioLinkDto }> {
    return { link: this.studio.link(await this.principal(request)) };
  }

  @Public()
  @Delete('studio/me')
  @HttpCode(204)
  async signOut(@Req() request: FastifyRequest, @Meta() meta: RequestMeta): Promise<void> {
    await this.studio.signOut(await this.principal(request), meta);
  }

  /**
   * The plugin reports the place open in Studio. A game that is not in the studio yet becomes a
   * suggestion a member adds on the website; nothing is created here.
   */
  @Public()
  @Post('studio/place')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute' } })
  async place(
    @Req() request: FastifyRequest,
    @Body(new ZodValidationPipe(ReportStudioPlaceSchema)) body: ReportStudioPlace,
    @Meta() meta: RequestMeta,
  ): Promise<StudioPlaceStatusDto> {
    const principal = await this.principal(request);
    const result = await this.candidates.propose(principal.ctx, {
      source: 'STUDIO',
      sourceLabel: principal.label,
      placeId: body.placeId > 0 ? String(body.placeId) : null,
      universeId: body.universeId > 0 ? String(body.universeId) : null,
      name: body.placeName ?? null,
    });
    switch (result.kind) {
      case 'existing':
        if (result.project.id === principal.project.id) return { status: 'linked' };
        return (await this.studio.followPlace(principal, result.project, meta))
          ? { status: 'switched', project: result.project }
          : { status: 'other_experience', project: result.project };
      case 'candidate':
        return result.candidate.unpublished
          ? { status: 'unpublished' }
          : {
              status: 'proposed',
              candidateId: result.candidate.id,
              reviewUrl: this.studio.experiencesUrl(principal),
            };
      case 'dismissed':
        return { status: 'dismissed' };
      case 'unpublished':
        return { status: 'unpublished' };
    }
  }

  // ───────────── Plugin: work ─────────────

  /** Body: the snapshot JSON as `application/octet-stream`, optionally gzip-encoded. */
  @Public()
  @Post('studio/audits')
  @HttpCode(201)
  @RouteConfig({ rateLimit: auditUploadRateLimit })
  async audit(
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(StudioAuditQuerySchema)) query: StudioAuditQuery,
    @Meta() meta: RequestMeta,
  ): Promise<AuditReportDto> {
    const { ctx, project } = await this.principal(request);
    const body = await snapshotBody(request);
    const report = await this.audits.runUpload(
      ctx,
      project.id,
      { format: 'studio', fileName: 'Roblox Studio', body, aiReview: query.aiReview },
      meta,
    );
    this.live.publish(ctx.org.id, project.id, {
      kind: 'check',
      detail: 'Check finished in Studio',
    });
    return report;
  }

  @Public()
  @Get('studio/audits/:auditRunId/ai-review')
  async aiReview(
    @Req() request: FastifyRequest,
    @Param(new ZodValidationPipe(StudioAuditRunParamsSchema)) params: { auditRunId: string },
  ): Promise<AiReviewOverviewDto> {
    const { ctx, project } = await this.principal(request);
    return this.reviews.overview(ctx, project.id, params.auditRunId);
  }

  @Public()
  @Get('studio/findings')
  async findings(@Req() request: FastifyRequest): Promise<{ items: FindingDto[] }> {
    const { ctx, project } = await this.principal(request);
    return { items: await this.audits.listFindings(ctx, project.id, { status: 'active' }) };
  }

  @Public()
  @Post('studio/assistant/runs')
  @HttpCode(202)
  @RouteConfig({ rateLimit: { ...aiRateLimit, keyGenerator: perBearerKey, max: 10 } })
  async ask(
    @Req() request: FastifyRequest,
    @Body(new ZodValidationPipe(StartAssistantRunSchema)) body: StartAssistantRun,
    @Meta() meta: RequestMeta,
  ): Promise<{ run: AssistantRunDto }> {
    const { ctx, project } = await this.principal(request);
    return { run: await this.assistant.startRun(ctx, project.id, body, meta) };
  }

  @Public()
  @Get('studio/assistant/runs/:runId')
  async answer(
    @Req() request: FastifyRequest,
    @Param(runIdParams) params: { runId: string },
  ): Promise<{ run: AssistantRunDto }> {
    const { ctx, project } = await this.principal(request);
    return { run: await this.assistant.getRun(ctx, project.id, params.runId) };
  }

  // ───────────── Plugin: AI fix suggestions ─────────────

  /** Crashes and metric drops of the connected experience that a fix can be asked for. */
  @Public()
  @Get('studio/fix-signals')
  async fixSignals(
    @Req() request: FastifyRequest,
  ): Promise<{ available: boolean; items: FixSignalDto[] }> {
    const { ctx, project } = await this.principal(request);
    return {
      available: this.fixes.available,
      items: await listFixSignals(this.health, this.insights, ctx, project.id),
    };
  }

  /**
   * Body: the snapshot JSON, as for checks. The signal is read again from stored data, so the
   * problem the model sees is shipLua's, never text from the plugin.
   */
  @Public()
  @Post('studio/fixes')
  @HttpCode(202)
  @RouteConfig({ rateLimit: { ...aiRateLimit, keyGenerator: perBearerKey, max: 6 } })
  async requestFix(
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(StudioFixQuerySchema)) query: StudioFixQuery,
    @Meta() meta: RequestMeta,
  ): Promise<{ fix: FixSuggestionDto }> {
    const { ctx, project } = await this.principal(request);
    const signal = (await listFixSignals(this.health, this.insights, ctx, project.id)).find(
      (s) => s.id === query.signalId,
    );
    if (!signal) {
      throw new AppError('not_found', 'That problem is no longer listed. Refresh and pick again.');
    }
    const scripts = readScripts(await snapshotBody(request));
    return { fix: await this.fixes.request(ctx, { projectId: project.id, signal, scripts }, meta) };
  }

  @Public()
  @Get('studio/fixes/:fixId')
  async getFix(
    @Req() request: FastifyRequest,
    @Param(new ZodValidationPipe(StudioFixParamsSchema)) params: { fixId: string },
  ): Promise<{ fix: FixSuggestionDto }> {
    const { ctx, project } = await this.principal(request);
    return { fix: await this.fixes.get(ctx, project.id, params.fixId) };
  }

  /** The plugin reports what the person did with one edit; shipLua never applies edits. */
  @Public()
  @Post('studio/fixes/:fixId/proposals/:index/decision')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  async decideFix(
    @Req() request: FastifyRequest,
    @Param(new ZodValidationPipe(StudioFixDecisionParamsSchema))
    params: { fixId: string; index: number },
    @Body(new ZodValidationPipe(StudioFixDecisionSchema)) body: StudioFixDecision,
    @Meta() meta: RequestMeta,
  ): Promise<{ fix: FixSuggestionDto }> {
    const { ctx, project } = await this.principal(request);
    return {
      fix: await this.fixes.decide(
        ctx,
        project.id,
        params.fixId,
        params.index,
        body.decision,
        meta,
      ),
    };
  }

  // ───────────── Website ─────────────

  @Get('orgs/:orgId/studio/pairings/:userCode')
  async pairing(
    @Auth() auth: RequestAuth,
    @Param(codeParams) params: { orgId: string; userCode: string },
  ): Promise<{ pairing: StudioPairingInfo }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { pairing: await this.studio.getPairing(ctx, params.userCode) };
  }

  @Get('orgs/:orgId/studio/nearby-pairings')
  async nearby(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ items: NearbyStudioPairingDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.studio.nearbyPairings(ctx, meta) };
  }

  @Post('orgs/:orgId/studio/pairings/approve')
  @HttpCode(204)
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute' } })
  async approve(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Body(new ZodValidationPipe(ApproveStudioPairingSchema)) body: ApproveStudioPairing,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.studio.approvePairing(ctx, body, meta);
  }

  @Post('orgs/:orgId/studio/pairings/:userCode/deny')
  @HttpCode(204)
  async deny(
    @Auth() auth: RequestAuth,
    @Param(codeParams) params: { orgId: string; userCode: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.studio.denyPairing(ctx, params.userCode, meta);
  }

  @Get('orgs/:orgId/studio/preferences')
  async preferences(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<{ preferences: StudioPreferencesDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { preferences: await this.studio.getPreferences(ctx) };
  }

  @Patch('orgs/:orgId/studio/preferences')
  async updatePreferences(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Body(new ZodValidationPipe(UpdateStudioPreferencesSchema)) body: UpdateStudioPreferences,
  ): Promise<{ preferences: StudioPreferencesDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { preferences: await this.studio.setPreferences(ctx, body) };
  }

  @Get('orgs/:orgId/studio/tokens')
  async tokens(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Query(new ZodValidationPipe(StudioTokenListQuerySchema)) query: StudioTokenListQuery,
  ): Promise<{ items: StudioTokenDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.studio.listTokens(ctx, { mine: query.mine === '1' }) };
  }

  @Delete('orgs/:orgId/studio/tokens/:tokenId')
  @HttpCode(204)
  async revoke(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(StudioTokenParamsSchema))
    params: { orgId: string; tokenId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.studio.revokeToken(ctx, params.tokenId, meta);
  }
}

/** The plugin's snapshot body as bytes, unzipped when it was sent gzip-encoded. */
export async function snapshotBody(request: FastifyRequest): Promise<Buffer> {
  const raw = await readUploadStream(request.body, MAX_UPLOAD_BYTES);
  if (request.headers['content-encoding'] !== 'gzip') {
    return raw;
  }
  try {
    return gunzipSync(raw, { maxOutputLength: MAX_UPLOAD_BYTES });
  } catch {
    throw new AppError('payload_too_large', 'The snapshot is larger than 50 MB or damaged.');
  }
}

function readScripts(body: Buffer): SourceScript[] {
  let json: unknown;
  try {
    json = JSON.parse(body.toString('utf8'));
  } catch {
    throw new AppError('validation_failed', 'The snapshot from Studio could not be read.');
  }
  const parsed = StudioSnapshotSchema.safeParse(json);
  if (!parsed.success) {
    throw new AppError(
      'validation_failed',
      'The snapshot from Studio is not in the expected format. Update the shipLua plugin.',
    );
  }
  return parseStudioSnapshot(parsed.data).scripts;
}
