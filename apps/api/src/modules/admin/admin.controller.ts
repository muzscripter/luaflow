import type { RequestMeta } from '@luaflow/audit-log';
import type { PlatformAdmin, PlatformAdminService, PlatformOpsService } from '@luaflow/billing';
import type { ConnectionsService } from '@luaflow/connections';
import { betaInviteEmail, type Mailer } from '@luaflow/mailer';
import {
  AdminAccessRequestDecisionSchema,
  AdminAuditQuerySchema,
  AdminConnectionParamsSchema,
  AdminRevokeConnectionRequestSchema,
  type AdminAccessRequestDecision,
  type AdminAuditQuery,
  type AdminRevokeConnectionRequest,
  AdminCancelSubscriptionRequestSchema,
  AdminCreateAccessInviteRequestSchema,
  AdminInviteOnlyRequestSchema,
  AdminMemberParamsSchema,
  AdminReferralCodeRequestSchema,
  AdminRefundRequestSchema,
  AdminRejectReferralRequestSchema,
  AdminRemoveMemberRequestSchema,
  type AdminCancelSubscriptionRequest,
  type AdminCreateAccessInviteRequest,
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
import { CONNECTIONS, MAILER, PLATFORM_ADMIN, PLATFORM_OPS } from '../../common/tokens.js';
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
    @Inject(PLATFORM_OPS) private readonly ops: PlatformOpsService,
    @Inject(CONNECTIONS) private readonly connections: ConnectionsService,
    @Inject(MAILER) private readonly mailer: Mailer,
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

  // ───────────── Beta waitlist, people, integrations, audit log ─────────────

  @Get('users/:id')
  async user(@Auth() auth: RequestAuth, @Param(idParams) params: { id: string }) {
    await this.as(auth);
    return { user: await this.ops.userDetail(params.id) };
  }

  @Get('access/requests')
  async accessRequests(@Auth() auth: RequestAuth) {
    await this.as(auth);
    return { items: await this.ops.listAccessRequests() };
  }

  /** Approving emails a one-use invite bound to the requester's address. */
  @Post('access/requests/:id/decision')
  @RouteConfig({ rateLimit: adminRateLimit })
  async decideAccessRequest(
    @Auth() auth: RequestAuth,
    @Param(idParams) params: { id: string },
    @Body(new ZodValidationPipe(AdminAccessRequestDecisionSchema)) body: AdminAccessRequestDecision,
    @Meta() meta: RequestMeta,
  ): Promise<{ approved: boolean; emailed: boolean }> {
    const admin = await this.as(auth);
    const invite = await this.ops.decideAccessRequest(admin, params.id, body, meta);
    if (!invite) return { approved: false, emailed: false };
    const emailed = await this.mailer
      .send(
        betaInviteEmail({
          to: invite.email,
          name: invite.name,
          url: invite.link,
          expiresAt: invite.expiresAt,
        }),
      )
      .then(() => true)
      .catch(() => false);
    return { approved: true, emailed };
  }

  @Get('integrations')
  async integrations(@Auth() auth: RequestAuth) {
    await this.as(auth);
    return this.ops.integrationHealth();
  }

  /**
   * Disconnects a studio's Roblox connection: revokes the grant at Roblox when it can, and
   * destroys every stored token either way. The person must still check their Roblox
   * authorized-apps page, because a Roblox-side grant can outlive what ShipLua holds.
   */
  @Post('studios/:id/connections/:connectionId/revoke')
  @RouteConfig({ rateLimit: moneyRateLimit })
  async revokeConnection(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(AdminConnectionParamsSchema))
    params: { id: string; connectionId: string },
    @Body(new ZodValidationPipe(AdminRevokeConnectionRequestSchema))
    body: AdminRevokeConnectionRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ remoteRevoked: boolean; secretsDestroyed: number }> {
    const admin = await this.as(auth);
    await this.admin.requireStudioSlug(params.id, body.confirmSlug);
    return this.connections.revokeByAdmin(
      params.id,
      params.connectionId,
      admin.userId,
      body.reason,
      meta,
    );
  }

  @Get('audit')
  async audit(@Auth() auth: RequestAuth, @Query(new ZodValidationPipe(AdminAuditQuerySchema)) query: AdminAuditQuery) {
    await this.as(auth);
    return { items: await this.ops.auditLog(query) };
  }
}
