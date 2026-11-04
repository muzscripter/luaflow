import type { RemoteConfigsService } from '@luaflow/analytics';
import type { RequestMeta } from '@luaflow/audit-log';
import {
  ProjectParamsSchema,
  RemoteConfigParamsSchema,
  RollbackRemoteConfigRequestSchema,
  SaveRemoteConfigRequestSchema,
  type RemoteConfigDto,
  type RemoteConfigVersionDto,
  type SaveRemoteConfigRequest,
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
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta } from '../../common/decorators.js';
import { RequiresModule } from '../../common/module.guard.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ORGS, REMOTE_CONFIGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { ARCHIVED_QUERY, WRITE_LIMIT, type ArchivedQuery } from './limits.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const configParams = new ZodValidationPipe(RemoteConfigParamsSchema);
const saveBody = new ZodValidationPipe(SaveRemoteConfigRequestSchema);

type ProjectParams = { orgId: string; projectId: string };
type ConfigParams = ProjectParams & { configId: string };

/** Every write publishes (`remote_config.publish`, human-only) and is versioned and audited. */
@RequiresModule('experiments')
@Controller('orgs/:orgId/projects/:projectId/configs')
export class RemoteConfigsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(REMOTE_CONFIGS) private readonly configs: RemoteConfigsService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Query(new ZodValidationPipe(ARCHIVED_QUERY)) query: ArchivedQuery,
  ): Promise<{ items: RemoteConfigDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      items: await this.configs.list(ctx, params.projectId, {
        includeArchived: query.archived === 'true',
      }),
    };
  }

  @Post()
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async create(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: ProjectParams,
    @Body(saveBody) body: SaveRemoteConfigRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ config: RemoteConfigDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { config: await this.configs.create(ctx, params.projectId, body, meta) };
  }

  @Get(':configId')
  async get(
    @Auth() auth: RequestAuth,
    @Param(configParams) params: ConfigParams,
  ): Promise<{ config: RemoteConfigDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { config: await this.configs.get(ctx, params.projectId, params.configId) };
  }

  @Put(':configId')
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async update(
    @Auth() auth: RequestAuth,
    @Param(configParams) params: ConfigParams,
    @Body(saveBody) body: SaveRemoteConfigRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ config: RemoteConfigDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      config: await this.configs.update(ctx, params.projectId, params.configId, body, meta),
    };
  }

  /** Archives the config; its history is kept. */
  @Delete(':configId')
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async archive(
    @Auth() auth: RequestAuth,
    @Param(configParams) params: ConfigParams,
    @Meta() meta: RequestMeta,
  ): Promise<{ config: RemoteConfigDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { config: await this.configs.archive(ctx, params.projectId, params.configId, meta) };
  }

  @Get(':configId/versions')
  async versions(
    @Auth() auth: RequestAuth,
    @Param(configParams) params: ConfigParams,
  ): Promise<{ items: RemoteConfigVersionDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.configs.versions(ctx, params.projectId, params.configId) };
  }

  @Post(':configId/rollback')
  @HttpCode(200)
  @RouteConfig({ rateLimit: WRITE_LIMIT })
  async rollback(
    @Auth() auth: RequestAuth,
    @Param(configParams) params: ConfigParams,
    @Body(new ZodValidationPipe(RollbackRemoteConfigRequestSchema)) body: { version: number },
    @Meta() meta: RequestMeta,
  ): Promise<{ config: RemoteConfigDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      config: await this.configs.rollback(
        ctx,
        params.projectId,
        params.configId,
        body.version,
        meta,
      ),
    };
  }
}
