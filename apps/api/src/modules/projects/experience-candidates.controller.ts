import type { RequestMeta } from '@luaflow/audit-log';
import {
  ExperienceCandidateListQuerySchema,
  ExperienceCandidateParamsSchema,
  OrgParamsSchema,
  type ExperienceCandidateListDto,
  type ExperienceCandidateStatusDto,
  type ProjectDto,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import type { ExperienceCandidatesService } from '@luaflow/projects';
import { Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { EXPERIENCE_CANDIDATES, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const candidateParams = new ZodValidationPipe(ExperienceCandidateParamsSchema);

/** Experiences Studio or an AI tool noticed, waiting for a member to add them. */
@Controller('orgs/:orgId/experience-candidates')
export class ExperienceCandidatesController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(EXPERIENCE_CANDIDATES) private readonly candidates: ExperienceCandidatesService,
  ) {}

  /** Polled every few seconds by the setup screen. */
  @Get()
  @RouteConfig({ rateLimit: { max: 120, timeWindow: '1 minute' } })
  async list(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Query(new ZodValidationPipe(ExperienceCandidateListQuerySchema))
    query: { status?: ExperienceCandidateStatusDto },
  ): Promise<ExperienceCandidateListDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.candidates.list(ctx, query.status);
  }

  @Post(':candidateId/accept')
  @HttpCode(200)
  async accept(
    @Auth() auth: RequestAuth,
    @Param(candidateParams) params: { orgId: string; candidateId: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ project: ProjectDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { project: await this.candidates.accept(ctx, params.candidateId, meta) };
  }

  @Post(':candidateId/dismiss')
  @HttpCode(204)
  async dismiss(
    @Auth() auth: RequestAuth,
    @Param(candidateParams) params: { orgId: string; candidateId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.candidates.dismiss(ctx, params.candidateId, meta);
  }
}
