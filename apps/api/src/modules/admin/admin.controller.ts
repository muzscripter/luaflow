import type { RequestMeta } from '@luaflow/audit-log';
import type { PlatformAdmin, PlatformAdminService } from '@luaflow/billing';
import type { ConnectionsService } from '@luaflow/connections';
import type { AccountErasureService } from '@luaflow/identity';
import {
  AdminBanRequestSchema,
  AdminCancelSubscriptionRequestSchema,
  AdminCreateAccessInviteRequestSchema,
  AdminDeleteUserRequestSchema,
  AdminKickRequestSchema,
  AdminMessageRequestSchema,
  AdminResetPlanRequestSchema,
  AdminUnbanRequestSchema,
  AdminInviteOnlyRequestSchema,
  AdminMemberParamsSchema,
  AdminReferralCodeRequestSchema,
  AdminRefundRequestSchema,
  AdminRejectReferralRequestSchema,
  AdminRemoveMemberRequestSchema,
  type AdminBanRequest,
  type AdminCancelSubscriptionRequest,
  type AdminCreateAccessInviteRequest,
  type AdminDeleteUserRequest,
  type AdminKickRequest,
  type AdminMessageRequest,
  type AdminResetPlanRequest,
  type AdminUnbanRequest,
  type AdminInviteOnlyRequest,
  type AdminReferralCodeRequest,
  type AdminRefundRequest,
  type AdminRejectReferralRequest,
  type AdminRemoveMemberRequest,
  AdminCompPlanRequestSchema,
  type AdminCompPlanRequest,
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
import { ACCOUNT_ERASURE, CONNECTIONS, PLATFORM_ADMIN } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const idParams = new ZodValidationPipe(AdminIdParamsSchema);
const search = new ZodValidationPipe(AdminSearchQuerySchema);
const adminRateLimit = { max: 60, timeWindow: '1 minute', keyGenerator: perIdentityKey };
/** Money and membership changes: few per minute, so a stuck button can't fire a burst. */
const moneyRateLimit = { max: 10, timeWindow: '1 minute', keyGenerator: perIdentityKey };

/** Internal tools for the ShipLua team. Every route re-checks admin access on the server. */
@Controller('admin')
export class AdminController {
  constructor(
    @Inject(PLATFORM_ADMIN) private readonly admin: PlatformAdminService,
    @Inject(ACCOUNT_ERASURE) private readonly erasure: AccountErasureService,
    @Inject(CONNECTIONS) private readonly connections: ConnectionsService,
  ) {}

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

  @Get('users/:id')
  async user(@Auth() auth: RequestAuth, @Param(idParams) params: { id: string }) {
    await this.as(auth);
    return { user: await this.admin.userDetail(params.id) };
  }

  @Post('users/:id/ban')
  @RouteConfig({ rateLimit: adminRateLimit })
  async ban(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminBanRequestSchema)) body: AdminBanRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ created: number }> {
    const admin = await this.as(auth);
    return this.admin.banUser(admin, params.id, body, meta);
  }

  @Post('users/:id/unban')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async unban(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminUnbanRequestSchema)) body: AdminUnbanRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.unbanUser(admin, params.id, body, meta);
  }

  @Post('users/:id/kick')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async kick(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminKickRequestSchema)) body: AdminKickRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.kickUser(admin, params.id, body.reason, meta);
  }

  @Post('users/:id/deletion')
  @HttpCode(204)
  @RouteConfig({ rateLimit: moneyRateLimit })
  async deleteUser(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminDeleteUserRequestSchema)) body: AdminDeleteUserRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.requireManagedUser(admin, params.id);
    await this.erasure.erase({
      userId: params.id,
      actorUserId: admin.userId,
      request: meta,
      reason: body.reason,
      revoker: this.connections,
    });
  }

  @Post('users/:id/message')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async message(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminMessageRequestSchema)) body: AdminMessageRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.sendMessage(admin, params.id, body, meta);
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

  @Put('studios/:id/plan')
  @HttpCode(204)
  @RouteConfig({ rateLimit: moneyRateLimit })
  async compPlan(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminCompPlanRequestSchema)) body: AdminCompPlanRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.setCompPlan(admin, params.id, body, meta);
  }

  @Post('studios/:id/plan/reset')
  @RouteConfig({ rateLimit: moneyRateLimit })
  async resetPlan(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminResetPlanRequestSchema)) body: AdminResetPlanRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ stripeLeftInPlace: boolean }> {
    const admin = await this.as(auth);
    return this.admin.resetPlan(admin, params.id, body, meta);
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
  @Post('studios/:id/members/:membershipId/removal')
  @HttpCode(204)
  @RouteConfig({ rateLimit: moneyRateLimit })
  async removeMember(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(AdminMemberParamsSchema))
    params: { id: string; membershipId: string },
    @Body(new ZodValidationPipe(AdminRemoveMemberRequestSchema)) body: AdminRemoveMemberRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.removeMember(admin, params.id, params.membershipId, body, meta);
  }

  @Post('studios/:id/subscription/cancel')
  @RouteConfig({ rateLimit: moneyRateLimit })
  async cancelSubscription(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminCancelSubscriptionRequestSchema))
    body: AdminCancelSubscriptionRequest,
    @Meta() meta: RequestMeta,
  ) {
    const admin = await this.as(auth);
    return this.admin.cancelSubscription(admin, params.id, body, meta);
  }

  @Get('studios/:id/payments')
  async payments(@Auth() auth: RequestAuth, @Param(idParams) params: { id: string }) {
    await this.as(auth);
    return { items: await this.admin.studioPayments(params.id) };
  }

  @Post('studios/:id/refunds')
  @RouteConfig({ rateLimit: moneyRateLimit })
  async refund(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminRefundRequestSchema)) body: AdminRefundRequest,
    @Meta() meta: RequestMeta,
  ) {
    const admin = await this.as(auth);
    return { refund: await this.admin.refundPayment(admin, params.id, body, meta) };
  }

  @Get('access')
  async access(@Auth() auth: RequestAuth) {
    await this.as(auth);
    return this.admin.access();
  }

  @Put('access/invite-only')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async inviteOnly(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(AdminInviteOnlyRequestSchema)) body: AdminInviteOnlyRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.setInviteOnly(admin, body, meta);
  }

  @Post('access/invites')
  @RouteConfig({ rateLimit: adminRateLimit })
  async createInvite(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(AdminCreateAccessInviteRequestSchema))
    body: AdminCreateAccessInviteRequest,
    @Meta() meta: RequestMeta,
  ) {
    const admin = await this.as(auth);
    return this.admin.createAccessInvite(admin, body, meta);
  }

  @Post('access/invites/:id/revoke')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async revokeInvite(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.revokeAccessInvite(admin, params.id, meta);
  }

  @Put('referral-codes/:id')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async referralCode(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminReferralCodeRequestSchema)) body: AdminReferralCodeRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.setReferralCodeDisabled(admin, params.id, body, meta);
  }

  @Post('referrals/:id/reject')
  @HttpCode(204)
  @RouteConfig({ rateLimit: adminRateLimit })
  async rejectReferral(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminRejectReferralRequestSchema))
    body: AdminRejectReferralRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const admin = await this.as(auth);
    await this.admin.rejectReferral(admin, params.id, body, meta);
  }
}
