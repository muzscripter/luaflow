import { toUserDto } from '@luaflow/identity';
import type { LibraryService, MemberLayoutService, ProfileService } from '@luaflow/library';
import {
  LibraryProjectParamsSchema,
  MemberUserParamsSchema,
  type ContributionsDto,
  type StudioMilestonesDto,
  OrgParamsSchema,
  SearchQuerySchema,
  UpdateLibraryProjectRequestSchema,
  UpdateMemberPreferencesRequestSchema,
  UpdateMembershipProfileRequestSchema,
  UpdateProfileRequestSchema,
  type MembershipProfileDto,
  type UpdateMembershipProfileRequest,
  type UpdateProfileRequest,
  type UserDto,
  type LibraryDto,
  type MemberPreferencesDto,
  type ScheduledAgentsDto,
  type SearchQuery,
  type SearchResponseDto,
  type UpdateLibraryProjectRequest,
  type UpdateMemberPreferencesRequest,
  UpdateMemberLayoutRequestSchema,
  type MemberLayoutDto,
  type UpdateMemberLayoutRequest,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { LIBRARY, MEMBER_LAYOUT, ORGS, PROFILE } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const projectParams = new ZodValidationPipe(LibraryProjectParamsSchema);
type ProjectParams = { orgId: string; projectId: string };

/** The member's library, studio search, scheduled agents and per-studio preferences. */
@Controller()
export class LibraryController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(LIBRARY) private readonly library: LibraryService,
    @Inject(PROFILE) private readonly profile: ProfileService,
    @Inject(MEMBER_LAYOUT) private readonly layout: MemberLayoutService,
  ) {}

  /** The member's own layout here: Home pins, familiarity, density and default range. */
  @Get('orgs/:orgId/me/layout')
  async getLayout(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ layout: MemberLayoutDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { layout: await this.layout.get(ctx) };
  }

  @Patch('orgs/:orgId/me/layout')
  async updateLayout(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(UpdateMemberLayoutRequestSchema)) body: UpdateMemberLayoutRequest,
  ): Promise<{ layout: MemberLayoutDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { layout: await this.layout.update(ctx, body) };
  }

  @Get('orgs/:orgId/members/:userId/contributions')
  async contributions(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MemberUserParamsSchema)) params: { orgId: string; userId: string },
  ): Promise<ContributionsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.profile.contributions(ctx, params.userId);
  }

  @Get('orgs/:orgId/milestones')
  async milestones(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<StudioMilestonesDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.profile.milestones(ctx);
  }

  @Patch('auth/profile')
  async updateProfile(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(UpdateProfileRequestSchema)) body: UpdateProfileRequest,
  ): Promise<{ user: UserDto }> {
    return { user: toUserDto(await this.profile.updateProfile(auth.user.id, body)) };
  }

  @Get('orgs/:orgId/me/membership')
  async membership(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ membership: MembershipProfileDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { membership: await this.profile.membershipProfile(ctx) };
  }

  @Patch('orgs/:orgId/me/membership')
  async updateMembership(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(UpdateMembershipProfileRequestSchema))
    body: UpdateMembershipProfileRequest,
  ): Promise<{ membership: MembershipProfileDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { membership: await this.profile.updateMembershipProfile(ctx, body) };
  }

  @Get('orgs/:orgId/library')
  async get(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<LibraryDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.library.library(ctx);
  }

  @Post('orgs/:orgId/library/experiences/:projectId/open')
  @HttpCode(204)
  async open(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.library.openProject(ctx, params.projectId);
  }

  @Patch('orgs/:orgId/library/experiences/:projectId')
  @HttpCode(204)
  async pin(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(new ZodValidationPipe(UpdateLibraryProjectRequestSchema))
    body: UpdateLibraryProjectRequest,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.library.setProjectPinned(ctx, params.projectId, body.pinned);
  }

  @Get('orgs/:orgId/search')
  @RouteConfig({ rateLimit: { max: 120, timeWindow: '1 minute' } })
  async search(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(new ZodValidationPipe(SearchQuerySchema)) query: SearchQuery,
  ): Promise<SearchResponseDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { results: await this.library.search(ctx, query.q) };
  }

  @Get('orgs/:orgId/scheduled')
  async scheduled(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<ScheduledAgentsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.library.scheduled(ctx);
  }

  @Get('orgs/:orgId/me/preferences')
  async preferences(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ preferences: MemberPreferencesDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { preferences: await this.library.preferences(ctx) };
  }

  @Patch('orgs/:orgId/me/preferences')
  async updatePreferences(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(UpdateMemberPreferencesRequestSchema))
    body: UpdateMemberPreferencesRequest,
  ): Promise<{ preferences: MemberPreferencesDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { preferences: await this.library.updatePreferences(ctx, body) };
  }
}
