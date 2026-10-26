import type { RequestMeta } from '@luaflow/audit-log';
import {
  AcceptInvitationRequestSchema,
  ChangeRoleRequestSchema,
  CreateInvitationRequestSchema,
  CreateOrgRequestSchema,
  InvitationParamsSchema,
  MemberParamsSchema,
  OrgParamsSchema,
  UpdateOrgRequestSchema,
  type AcceptInvitationRequest,
  type ChangeRoleRequest,
  type CreateInvitationRequest,
  type CreateOrgRequest,
  type InvitationDto,
  type MemberDto,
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
} from '@nestjs/common';
import { Auth, Meta } from '../../common/decorators.js';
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

  @Post('invitations/accept')
  @HttpCode(200)
  async accept(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(AcceptInvitationRequestSchema)) body: AcceptInvitationRequest,
    @Meta() meta: RequestMeta,
  ): Promise<OrgWithRole> {
    return this.orgs.acceptInvitation(auth.user, body.token, meta);
  }
}
