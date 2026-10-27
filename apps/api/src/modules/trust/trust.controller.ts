import type { RequestMeta } from '@luaflow/audit-log';
import {
  AffectedRequestSchema,
  CreateReportRequestSchema,
  TrustIdParamsSchema,
  type AffectedRequest,
  type AnnouncementsResponse,
  type CreateReportRequest,
  type KnownIssueDto,
  type KnownIssuesForUserResponse,
  type MyReportDto,
  type MyReportsResponse,
  type PublicStatusResponse,
} from '@luaflow/contracts';
import type { TrustService } from '@luaflow/trust';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { TRUST } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

export const reportRateLimit = {
  max: 10,
  timeWindow: '1 hour',
  keyGenerator: (request: FastifyRequest) => `report:${request.auth?.user.id ?? request.ip}`,
};

const idParams = new ZodValidationPipe(TrustIdParamsSchema);

/**
 * Trust and feedback for everyone: the public status page, announcements, and a signed-in
 * person's own bug reports and feedback.
 */
@Controller()
export class TrustController {
  constructor(@Inject(TRUST) private readonly trust: TrustService) {}

  @Public()
  @Get('public/status')
  async status(@Res({ passthrough: true }) reply: FastifyReply): Promise<PublicStatusResponse> {
    void reply.header('cache-control', 'public, max-age=30');
    return this.trust.publicStatus();
  }

  @Get('announcements')
  async announcements(): Promise<AnnouncementsResponse> {
    return { items: await this.trust.activeAnnouncements('signed-in') };
  }

  @Get('known-issues')
  knownIssues(@Auth() auth: RequestAuth): Promise<KnownIssuesForUserResponse> {
    return this.trust.knownIssuesForUser(auth.user.id);
  }

  @Put('known-issues/:id/affected')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  setAffected(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AffectedRequestSchema)) body: AffectedRequest,
  ): Promise<KnownIssueDto> {
    return this.trust.setAffected(auth.user.id, params.id, body.affected);
  }

  @Get('reports')
  async myReports(@Auth() auth: RequestAuth): Promise<MyReportsResponse> {
    return { items: await this.trust.myReports(auth.user.id) };
  }

  @Post('reports')
  @HttpCode(201)
  @RouteConfig({ rateLimit: reportRateLimit })
  createReport(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(CreateReportRequestSchema)) body: CreateReportRequest,
    @Meta() meta: RequestMeta,
  ): Promise<MyReportDto> {
    return this.trust.createReport(auth.user, body, meta.userAgent ?? null);
  }
}
