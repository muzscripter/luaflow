import type { RequestMeta } from '@luaflow/audit-log';
import {
  AcceptInvitationRequestSchema,
  AppError,
  ChangeRoleRequestSchema,
  CreateInvitationRequestSchema,
  CreateInviteLinkRequestSchema,
  CreateOrgRequestSchema,
  InvitationParamsSchema,
  InviteLinkParamsSchema,
  InviteLinkTokenRequestSchema,
  MemberParamsSchema,
  MyInvitationParamsSchema,
  OrgParamsSchema,
  UpdateOrgRequestSchema,
  type AcceptInvitationRequest,
  type ChangeRoleRequest,
  type CreateInvitationRequest,
  type CreateInviteLinkRequest,
  type CreateOrgRequest,
  type InvitationDto,
  type InviteLinkCreatedDto,
  type InviteLinkDto,
  type InviteLinkPreviewDto,
  type InviteLinkTokenRequest,
  type MemberDto,
  type MyInvitationDto,
  type OrgDto,
  type OrgWithRole,
  type UpdateOrgRequest,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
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
  Put,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);

@Controller()
export class OrgsController {
  constructor(@Inject(ORGS) private readonly orgs: OrgsService) {}

  @Post('orgs')
  async create(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(CreateOrgRequestSchema)) body: CreateOrgRequest,
    @Meta() meta: RequestMeta,
  ): Promise<OrgWithRole> {
    return this.orgs.createOrg(auth.user, body, meta);
  }

  @Get('orgs')
  async list(@Auth() auth: RequestAuth): Promise<{ items: OrgWithRole[] }> {
    return { items: await this.orgs.listMyOrgs(auth.user.id) };
  }

  @Get('orgs/allowance')
  async allowance(@Auth() auth: RequestAuth) {
    return this.orgs.ownedStudioAllowance(auth.user.id);
  }

  @Get('orgs/:orgId')
  async get(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<OrgWithRole> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.orgs.getOrg(ctx);
  }

  @Patch('orgs/:orgId')
  async update(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(UpdateOrgRequestSchema)) body: UpdateOrgRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ org: OrgDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { org: await this.orgs.updateOrg(ctx, body, meta) };
  }

  @Get('orgs/:orgId/members')
  async members(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ items: MemberDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.orgs.listMembers(ctx) };
  }

  @Patch('orgs/:orgId/members/:membershipId')
  async changeRole(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MemberParamsSchema))
    params: { orgId: string; membershipId: string },
    @Body(new ZodValidationPipe(ChangeRoleRequestSchema)) body: ChangeRoleRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ member: MemberDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { member: await this.orgs.changeRole(ctx, params.membershipId, body.role, meta) };
  }

  @Delete('orgs/:orgId/members/:membershipId')
  @HttpCode(204)
  async removeMember(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MemberParamsSchema))
    params: { orgId: string; membershipId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.orgs.removeMember(ctx, params.membershipId, meta);
  }

  @Post('orgs/:orgId/invitations')
  async invite(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateInvitationRequestSchema)) body: CreateInvitationRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ invitation: InvitationDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { invitation: await this.orgs.createInvitation(ctx, auth.user, body, meta) };
  }

  @Get('orgs/:orgId/invitations')
  async invitations(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ items: InvitationDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.orgs.listInvitations(ctx) };
  }

  @Delete('orgs/:orgId/invitations/:invitationId')
  @HttpCode(204)
  async revokeInvitation(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(InvitationParamsSchema))
    params: { orgId: string; invitationId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.orgs.revokeInvitation(ctx, params.invitationId, meta);
  }

  @Get('invitations/mine')
  async myInvitations(@Auth() auth: RequestAuth): Promise<{ invitations: MyInvitationDto[] }> {
    return { invitations: await this.orgs.listMyInvitations(auth.user) };
  }

  @Post('invitations/mine/:invitationId/accept')
  @HttpCode(200)
  async acceptMine(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MyInvitationParamsSchema)) params: { invitationId: string },
    @Meta() meta: RequestMeta,
  ): Promise<OrgWithRole> {
    return this.orgs.acceptMyInvitation(auth.user, params.invitationId, meta);
  }

  @Post('invitations/accept')
  @HttpCode(200)
  async accept(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(AcceptInvitationRequestSchema)) body: AcceptInvitationRequest,
    @Meta() meta: RequestMeta,
  ): Promise<OrgWithRole> {
    return this.orgs.acceptInvitation(auth.user, body.token, meta);
  }

  // ───────────── Studio icon ─────────────

  /** Body: the image itself (PNG, JPEG or WebP, at most 512 KB) with its own content type. */
  @Put('orgs/:orgId/icon')
  async putIcon(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Req() request: FastifyRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ org: OrgDto }> {
    const body = request.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new AppError('validation_failed', 'Send the image as the request body.');
    }
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const contentType = String(request.headers['content-type'] ?? '');
    return { org: await this.orgs.setIcon(ctx, contentType, body, meta) };
  }

  @Get('orgs/:orgId/icon')
  async getIcon(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Res({ passthrough: false }) reply: FastifyReply,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const icon = await this.orgs.getIcon(ctx);
    if (!icon) {
      throw new AppError('not_found', 'This studio has no icon.');
    }
    // Members only: private cache, and the URL carries the version so it can be cached long.
    await reply
      .header('content-type', icon.contentType)
      .header('cache-control', 'private, max-age=86400')
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'")
      .send(icon.bytes);
  }

  @Delete('orgs/:orgId/icon')
  async deleteIcon(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ org: OrgDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { org: await this.orgs.removeIcon(ctx, meta) };
  }

  // ───────────── Invite links ─────────────

  @Post('orgs/:orgId/invite-links')
  async createInviteLink(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateInviteLinkRequestSchema)) body: CreateInviteLinkRequest,
    @Meta() meta: RequestMeta,
  ): Promise<InviteLinkCreatedDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.orgs.createInviteLink(ctx, body, meta);
  }

  @Get('orgs/:orgId/invite-links')
  async inviteLinks(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ items: InviteLinkDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.orgs.listInviteLinks(ctx) };
  }

  @Delete('orgs/:orgId/invite-links/:linkId')
  @HttpCode(204)
  async revokeInviteLink(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(InviteLinkParamsSchema)) params: { orgId: string; linkId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.orgs.revokeInviteLink(ctx, params.linkId, meta);
  }

  /** Signed-out preview for the join page; the token itself is the only credential. */
  @Public()
  @Post('invite-links/preview')
  @HttpCode(200)
  async previewInviteLink(
    @Body(new ZodValidationPipe(InviteLinkTokenRequestSchema)) body: InviteLinkTokenRequest,
  ): Promise<InviteLinkPreviewDto> {
    return this.orgs.previewInviteLink(body.token);
  }

  @Post('invite-links/accept')
  @HttpCode(200)
  async acceptInviteLink(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(InviteLinkTokenRequestSchema)) body: InviteLinkTokenRequest,
    @Meta() meta: RequestMeta,
  ): Promise<OrgWithRole> {
    return this.orgs.acceptInviteLink(auth.user, body.token, meta);
  }
}
