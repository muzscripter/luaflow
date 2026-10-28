import {
  AdminReportUpdateSchema,
  AdminReportsQuerySchema,
  AnnouncementWriteSchema,
  KnownIssueWriteSchema,
  TrustIdParamsSchema,
  type AdminKnownIssueDto,
  type AdminReportDto,
  type AdminReportUpdateParsed,
  type AdminReportsQuery,
  type AdminTrustOverview,
  type AnnouncementDto,
  type AnnouncementWriteParsed,
  type KnownIssueWriteParsed,
} from '@luaflow/contracts';
import type { TrustService } from '@luaflow/trust';
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth } from '../../common/decorators.js';
import { perIdentityKey } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { TRUST } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const idParams = new ZodValidationPipe(TrustIdParamsSchema);
const writeRateLimit = { max: 60, timeWindow: '1 minute', keyGenerator: perIdentityKey };

/**
 * The shipLua team's triage tools: reports, known issues and announcements. Every route checks
 * PLATFORM_ADMIN_EMAILS, a verified email, and a two-step-verified session. Non-admins get 404.
 */
@Controller('trust-admin')
export class TrustAdminController {
  constructor(@Inject(TRUST) private readonly trust: TrustService) {}

  @Get('me')
  async me(@Auth() auth: RequestAuth): Promise<{ admin: true }> {
    await this.trust.assertAdminSession(auth.user, auth.sessionId);
    return { admin: true };
  }

  @Get('overview')
  overview(
    @Auth() auth: RequestAuth,
    @Query(new ZodValidationPipe(AdminReportsQuerySchema)) query: AdminReportsQuery,
  ): Promise<AdminTrustOverview> {
    return this.trust.adminOverview(auth.user, auth.sessionId, query);
  }

  @Patch('reports/:id')
  @RouteConfig({ rateLimit: writeRateLimit })
  updateReport(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminReportUpdateSchema)) body: AdminReportUpdateParsed,
  ): Promise<AdminReportDto> {
    return this.trust.updateReport(auth.user, auth.sessionId, params.id, body);
  }

  @Post('known-issues')
  @HttpCode(201)
  @RouteConfig({ rateLimit: writeRateLimit })
  createIssue(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(KnownIssueWriteSchema)) body: KnownIssueWriteParsed,
  ): Promise<AdminKnownIssueDto> {
    return this.trust.createIssue(auth.user, auth.sessionId, body);
  }

  @Patch('known-issues/:id')
  @RouteConfig({ rateLimit: writeRateLimit })
  updateIssue(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(KnownIssueWriteSchema)) body: KnownIssueWriteParsed,
  ): Promise<AdminKnownIssueDto> {
    return this.trust.updateIssue(auth.user, auth.sessionId, params.id, body);
  }

  @Post('announcements')
  @HttpCode(201)
  @RouteConfig({ rateLimit: writeRateLimit })
  createAnnouncement(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(AnnouncementWriteSchema)) body: AnnouncementWriteParsed,
  ): Promise<AnnouncementDto> {
    return this.trust.createAnnouncement(auth.user, auth.sessionId, body);
  }

  @Patch('announcements/:id')
  @RouteConfig({ rateLimit: writeRateLimit })
  updateAnnouncement(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AnnouncementWriteSchema)) body: AnnouncementWriteParsed,
  ): Promise<AnnouncementDto> {
    return this.trust.updateAnnouncement(auth.user, auth.sessionId, params.id, body);
  }

  @Post('announcements/:id/end')
  @HttpCode(200)
  @RouteConfig({ rateLimit: writeRateLimit })
  endAnnouncement(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
  ): Promise<AnnouncementDto> {
    return this.trust.endAnnouncement(auth.user, auth.sessionId, params.id);
  }
}
