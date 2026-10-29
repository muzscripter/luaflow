import type { SdkService } from '@luaflow/analytics';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  CreateIngestKeyRequestSchema,
  IngestKeyParamsSchema,
  LiveEventsQuerySchema,
  OrgParamsSchema,
  ProjectParamsSchema,
  type CreateIngestKeyRequest,
  type CreatedIngestKeyDto,
  type IngestKeyDto,
  type LiveEventDto,
  type LiveEventsQuery,
  type SdkStatusDto,
  type SdkUpdatesDto,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Delete, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ANALYTICS_SDK, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);

/** SDK setup for one experience: keys, ingestion health and the live event debugger. */
@Controller('orgs/:orgId/projects/:projectId/analytics/sdk')
export class SdkController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(ANALYTICS_SDK) private readonly sdk: SdkService,
  ) {}

  @Get('status')
  async status(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<SdkStatusDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.sdk.status(ctx, params.projectId);
  }

  @Get('events')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  async events(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Query(new ZodValidationPipe(LiveEventsQuerySchema)) query: LiveEventsQuery,
  ): Promise<{ items: LiveEventDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.sdk.liveEvents(ctx, params.projectId, query) };
  }

  @Post('keys')
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  async createKey(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(CreateIngestKeyRequestSchema)) body: CreateIngestKeyRequest,
    @Meta() meta: RequestMeta,
  ): Promise<CreatedIngestKeyDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.sdk.createKey(ctx, params.projectId, body, meta);
  }

  @Delete('keys/:keyId')
  async revokeKey(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(IngestKeyParamsSchema))
    params: { orgId: string; projectId: string; keyId: string },
    @Meta() meta: RequestMeta,
  ): Promise<IngestKeyDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.sdk.revokeKey(ctx, params.projectId, params.keyId, meta);
  }
}

/** Studio-wide: games whose servers run an older SDK, for the dashboard's "Update available". */
@Controller('orgs/:orgId/analytics/sdk')
export class SdkUpdatesController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(ANALYTICS_SDK) private readonly sdk: SdkService,
  ) {}

  @Get('updates')
  async updates(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<SdkUpdatesDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.sdk.updates(ctx);
  }
}
