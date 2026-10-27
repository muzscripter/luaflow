import type { RequestMeta } from '@luaflow/audit-log';
import {
  MakeWorkTasksRequestSchema,
  OrgParamsSchema,
  UpdateWorkSessionRequestSchema,
  WorkLogSettingsSchema,
  WorkSessionListQuerySchema,
  WorkSessionParamsSchema,
  type MakeWorkTasksRequest,
  type WorkLogSettingsDto,
  type WorkSessionDto,
  type WorkSessionListDto,
  type WorkSessionStatusDto,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import type { WorkSessionsService } from '@luaflow/work';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Auth, Meta } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ORGS, WORK_SESSIONS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const sessionParams = new ZodValidationPipe(WorkSessionParamsSchema);

/** The work log AI tools keep for a person. Each person sees only their own sessions. */
@Controller('orgs/:orgId')
export class WorkSessionsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(WORK_SESSIONS) private readonly sessions: WorkSessionsService,
  ) {}

  @Get('work-sessions')
  async list(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(new ZodValidationPipe(WorkSessionListQuerySchema))
    query: { status?: WorkSessionStatusDto },
  ): Promise<WorkSessionListDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.sessions.list(ctx, query.status);
  }

  @Get('work-sessions/:sessionId')
  async get(
    @Auth() auth: RequestAuth,
    @Param(sessionParams) params: { orgId: string; sessionId: string },
  ): Promise<{ session: WorkSessionDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { session: await this.sessions.get(ctx, params.sessionId) };
  }

  @Patch('work-sessions/:sessionId')
  async update(
    @Auth() auth: RequestAuth,
    @Param(sessionParams) params: { orgId: string; sessionId: string },
    @Body(new ZodValidationPipe(UpdateWorkSessionRequestSchema))
    body: { status: WorkSessionStatusDto },
  ): Promise<{ session: WorkSessionDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { session: await this.sessions.setStatus(ctx, params.sessionId, body.status) };
  }

  @Post('work-sessions/:sessionId/tasks')
  @HttpCode(200)
  async makeTasks(
    @Auth() auth: RequestAuth,
    @Param(sessionParams) params: { orgId: string; sessionId: string },
    @Body(new ZodValidationPipe(MakeWorkTasksRequestSchema)) body: MakeWorkTasksRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ session: WorkSessionDto; created: number }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.sessions.makeTasks(ctx, params.sessionId, body, meta);
  }

  @Get('work-log/settings')
  async settings(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<WorkLogSettingsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.sessions.getSettings(ctx);
  }

  @Put('work-log/settings')
  async saveSettings(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(WorkLogSettingsSchema)) body: WorkLogSettingsDto,
    @Meta() meta: RequestMeta,
  ): Promise<WorkLogSettingsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.sessions.setSettings(ctx, body, meta);
  }
}
