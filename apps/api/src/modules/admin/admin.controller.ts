import type { RequestMeta } from '@luaflow/audit-log';
import type { PlatformAdmin, PlatformAdminService } from '@luaflow/billing';
import {
  AdminCreateBetaCodeRequestSchema,
  AdminFreezeRequestSchema,
  AdminGrantCreditsRequestSchema,
  AdminHostedAiRequestSchema,
  AdminIdParamsSchema,
  AdminSearchQuerySchema,
  AdminSuspendRequestSchema,
  type AdminCreateBetaCodeRequest,
  type AdminFreezeRequest,
  type AdminGrantCreditsRequest,
  type AdminHostedAiRequest,
  type AdminSearchQuery,
  type AdminSuspendRequest,
} from '@luaflow/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta } from '../../common/decorators.js';
import { perIdentityKey } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { PLATFORM_ADMIN } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const idParams = new ZodValidationPipe(AdminIdParamsSchema);
const search = new ZodValidationPipe(AdminSearchQuerySchema);
const adminRateLimit = { max: 60, timeWindow: '1 minute', keyGenerator: perIdentityKey };

/** Internal tools for the ShipLua team. Every route re-checks admin access on the server. */
@Controller('admin')
export class AdminController {
  constructor(@Inject(PLATFORM_ADMIN) private readonly admin: PlatformAdminService) {}

  private as(auth: RequestAuth): Promise<PlatformAdmin> {
    return this.admin.authorize(auth.user.id, auth.sessionId);
  }

  @Get('me')
  async me(@Auth() auth: RequestAuth): Promise<{ email: string }> {
    const admin = await this.as(auth);
    return { email: admin.email };
  }

  @Get('overview')
  async overview(@Auth() auth: RequestAuth) {
    await this.as(auth);
    return this.admin.overview();
  }

  @Get('users')
  async users(@Auth() auth: RequestAuth, @Query(search) query: AdminSearchQuery) {
    await this.as(auth);
    return { items: await this.admin.searchUsers(query.q) };
  }

  @Post('users/:id/suspension')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async suspend(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminSuspendRequestSchema)) body: AdminSuspendRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.setUserSuspended(admin, params.id, body.suspended, body.reason, meta);
  }

  @Get('studios')
  async studios(@Auth() auth: RequestAuth, @Query(search) query: AdminSearchQuery) {
    await this.as(auth);
    return { items: await this.admin.searchStudios(query.q) };
  }

  @Get('studios/:id')
  async studio(@Auth() auth: RequestAuth, @Param(idParams) params: { id: string }) {
    await this.as(auth);
    return { studio: await this.admin.studioDetail(params.id) };
  }

  @Post('studios/:id/credits')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async grant(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminGrantCreditsRequestSchema)) body: AdminGrantCreditsRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.grantCredits(admin, params.id, body, meta);
  }

  @Put('studios/:id/freeze')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async freeze(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminFreezeRequestSchema)) body: AdminFreezeRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.setStudioFrozen(admin, params.id, body, meta);
  }

  @Get('ai')
  async ai(@Auth() auth: RequestAuth) {
    await this.as(auth);
    return this.admin.aiOperations();
  }

  @Put('flags/hosted-ai')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async hostedAi(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(AdminHostedAiRequestSchema)) body: AdminHostedAiRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.setHostedAi(admin, body.enabled, body.reason, meta);
  }

  @Get('payment-events')
  async paymentEvents(@Auth() auth: RequestAuth) {
    await this.as(auth);
    return { items: await this.admin.paymentEvents() };
  }

  @Get('beta-codes')
  async betaCodes(@Auth() auth: RequestAuth) {
    await this.as(auth);
    return { items: await this.admin.listBetaCodes() };
  }

  @Post('beta-codes')
  @RouteConfig({ rateLimit: adminRateLimit })
  async createBetaCode(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(AdminCreateBetaCodeRequestSchema)) body: AdminCreateBetaCodeRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ id: string; code: string }> {
    const admin = await this.as(auth);
    return this.admin.createBetaCode(admin, body, meta);
  }

  @Post('beta-codes/:id/disable')
  @HttpCode(204)
  async disableBetaCode(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.disableBetaCode(admin, params.id, meta);
  }
}
