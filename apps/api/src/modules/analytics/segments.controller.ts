import type { SegmentSnapshotDto, SegmentsService } from '@luaflow/analytics';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  ProjectParamsSchema,
  SaveSegmentRequestSchema,
  SegmentDefinitionSchema,
  SegmentParamsSchema,
  type SaveSegmentRequest,
  type SegmentDefinition,
  type SegmentDto,
  type SegmentEstimateDto,
  type SegmentSizeDto,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Delete, Get, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { z } from 'zod';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ORGS, SEGMENTS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { ARCHIVED_QUERY, WRITE_LIMIT, type ArchivedQuery } from './limits.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const segmentParams = new ZodValidationPipe(SegmentParamsSchema);
const saveBody = new ZodValidationPipe(SaveSegmentRequestSchema);
const estimateBody = new ZodValidationPipe(
  z.object({ definition: SegmentDefinitionSchema }).strict(),
);
const archivedQuery = new ZodValidationPipe(ARCHIVED_QUERY);
const sizeQuery = new ZodValidationPipe(z.object({ refresh: z.enum(['1']).optional() }).strict());

type ProjectParams = { orgId: string; projectId: string };
type SegmentParams = ProjectParams & { segmentId: string };

@Controller('orgs/:orgId/projects/:projectId/segments')
export class SegmentsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(SEGMENTS) private readonly segments: SegmentsService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Query(archivedQuery) query: ArchivedQuery,
  ): Promise<{ items: SegmentDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      items: await this.segments.list(ctx, params.projectId, {
        includeArchived: query.archived === 'true',
      }),
    };
  }

  @Post()
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async create(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(saveBody) body: SaveSegmentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ segment: SegmentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { segment: await this.segments.create(ctx, params.projectId, body, meta) };
  }

  /** Live size of an unsaved definition, for the builder. */
  @Post('estimate')
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async estimate(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(estimateBody) body: { definition: SegmentDefinition },
  ): Promise<SegmentEstimateDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.segments.estimate(ctx, params.projectId, body.definition);
  }

  @Get(':segmentId')
  async get(
    @Auth() auth: RequestAuth,
    @Param(segmentParams) params: SegmentParams,
  ): Promise<{ segment: SegmentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { segment: await this.segments.get(ctx, params.projectId, params.segmentId) };
  }

  /** Member count: cached while fresh (15 minutes), otherwise counted and cached. */
  @Get(':segmentId/size')
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async size(
    @Auth() auth: RequestAuth,
    @Param(segmentParams) params: SegmentParams,
    @Query(sizeQuery) query: { refresh?: '1' },
  ): Promise<SegmentSizeDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.segments.size(ctx, params.projectId, params.segmentId, {
      refresh: query.refresh === '1',
    });
  }

  @Put(':segmentId')
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async update(
    @Auth() auth: RequestAuth,
    @Param(segmentParams) params: SegmentParams,
    @Body(saveBody) body: SaveSegmentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ segment: SegmentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      segment: await this.segments.update(ctx, params.projectId, params.segmentId, body, meta),
    };
  }

  /** Archives; segments are never deleted so experiments that used one keep their record. */
  @Delete(':segmentId')
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async archive(
    @Auth() auth: RequestAuth,
    @Param(segmentParams) params: SegmentParams,
    @Meta() meta: RequestMeta,
  ): Promise<{ segment: SegmentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      segment: await this.segments.archive(ctx, params.projectId, params.segmentId, meta),
    };
  }

  @Post(':segmentId/snapshots')
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async snapshot(
    @Auth() auth: RequestAuth,
    @Param(segmentParams) params: SegmentParams,
    @Meta() meta: RequestMeta,
  ): Promise<{ snapshot: SegmentSnapshotDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      snapshot: await this.segments.snapshot(ctx, params.projectId, params.segmentId, meta),
    };
  }

  @Get(':segmentId/snapshots')
  async snapshots(
    @Auth() auth: RequestAuth,
    @Param(segmentParams) params: SegmentParams,
  ): Promise<{ items: SegmentSnapshotDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      items: await this.segments.listSnapshots(ctx, params.projectId, params.segmentId),
    };
  }
}
