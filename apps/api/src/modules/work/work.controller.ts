import type { RequestMeta } from '@luaflow/audit-log';
import {
  AddTaskDependencyRequestSchema,
  CreateLiveOpsEventRequestSchema,
  CreateReleaseRequestSchema,
  LiveOpsEventListQuerySchema,
  LiveOpsEventParamsSchema,
  ShiftEventTasksRequestSchema,
  UpdateLiveOpsEventRequestSchema,
  CreateTaskCommentRequestSchema,
  CreateTaskRequestSchema,
  FindingTaskParamsSchema,
  OrgParamsSchema,
  ReleaseParamsSchema,
  TaskDependencyParamsSchema,
  TaskListQuerySchema,
  TaskParamsSchema,
  TodayQuerySchema,
  UpdateReleaseRequestSchema,
  UpdateTaskRequestSchema,
  type AddTaskDependencyRequest,
  type CommandCenterDto,
  type CreateLiveOpsEventRequest,
  type CreateReleaseRequest,
  type LiveOpsEventDetailDto,
  type LiveOpsEventDto,
  type LiveOpsEventListQuery,
  type ShiftEventTasksRequest,
  type UpdateLiveOpsEventRequest,
  type CreateTaskCommentRequest,
  type CreateTaskRequest,
  type ReleaseDetailDto,
  type ReleaseDto,
  type TaskCommentDto,
  type TaskDetailDto,
  type TaskListQuery,
  type TaskSummaryDto,
  type TodayQuery,
  type UpdateReleaseRequest,
  type UpdateTaskRequest,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import type { WorkService } from '@luaflow/work';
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
  Query,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Auth, Meta } from '../../common/decorators.js';
import { RequiresModule } from '../../common/module.guard.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ORGS, WORK } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const taskParams = new ZodValidationPipe(TaskParamsSchema);
const releaseParams = new ZodValidationPipe(ReleaseParamsSchema);
const eventParams = new ZodValidationPipe(LiveOpsEventParamsSchema);
type EventParams = { orgId: string; eventId: string };
const todayQuery = new ZodValidationPipe(TodayQuerySchema);
const TaskNumberParamsSchema = z
  .object({ orgId: z.uuid(), number: z.coerce.number().int().min(1).max(999_999_999) })
  .strict();

@Controller('orgs/:orgId')
export class WorkController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(WORK) private readonly work: WorkService,
  ) {}

  @Get('command-center')
  async commandCenter(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(todayQuery) query: TodayQuery,
  ): Promise<CommandCenterDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.work.commandCenter(ctx, query.today);
  }

  @Get('tasks')
  async listTasks(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(new ZodValidationPipe(TaskListQuerySchema)) query: TaskListQuery,
  ): Promise<{ items: TaskSummaryDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.work.listTasks(ctx, query) };
  }

  @Post('tasks')
  async createTask(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateTaskRequestSchema)) body: CreateTaskRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ task: TaskDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { task: await this.work.createTask(ctx, body, meta) };
  }

  @Get('tasks/by-number/:number')
  async taskByNumber(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(TaskNumberParamsSchema)) params: { orgId: string; number: number },
  ): Promise<{ task: TaskDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { task: await this.work.getTaskByNumber(ctx, params.number) };
  }

  @Get('tasks/:taskId')
  async getTask(
    @Auth() auth: RequestAuth,
    @Param(taskParams) params: { orgId: string; taskId: string },
  ): Promise<{ task: TaskDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { task: await this.work.getTask(ctx, params.taskId) };
  }

  @Patch('tasks/:taskId')
  async updateTask(
    @Auth() auth: RequestAuth,
    @Param(taskParams) params: { orgId: string; taskId: string },
    @Body(new ZodValidationPipe(UpdateTaskRequestSchema)) body: UpdateTaskRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ task: TaskDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { task: await this.work.updateTask(ctx, params.taskId, body, meta) };
  }

  @Delete('tasks/:taskId')
  @HttpCode(204)
  async deleteTask(
    @Auth() auth: RequestAuth,
    @Param(taskParams) params: { orgId: string; taskId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.work.deleteTask(ctx, params.taskId, meta);
  }

  @Post('tasks/:taskId/comments')
  async comment(
    @Auth() auth: RequestAuth,
    @Param(taskParams) params: { orgId: string; taskId: string },
    @Body(new ZodValidationPipe(CreateTaskCommentRequestSchema)) body: CreateTaskCommentRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ comment: TaskCommentDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { comment: await this.work.addComment(ctx, params.taskId, body, meta) };
  }

  @Post('tasks/:taskId/dependencies')
  async addDependency(
    @Auth() auth: RequestAuth,
    @Param(taskParams) params: { orgId: string; taskId: string },
    @Body(new ZodValidationPipe(AddTaskDependencyRequestSchema)) body: AddTaskDependencyRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ task: TaskDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { task: await this.work.addDependency(ctx, params.taskId, body.blockedById, meta) };
  }

  @Delete('tasks/:taskId/dependencies/:blockedById')
  async removeDependency(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(TaskDependencyParamsSchema))
    params: { orgId: string; taskId: string; blockedById: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ task: TaskDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return {
      task: await this.work.removeDependency(ctx, params.taskId, params.blockedById, meta),
    };
  }

  /** Idempotent: answers 201 when it made the task and 200 when one already existed. */
  @Post('projects/:projectId/findings/:findingId/task')
  async taskFromFinding(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(FindingTaskParamsSchema))
    params: { orgId: string; projectId: string; findingId: string },
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<{ task: TaskDetailDto; created: boolean }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const result = await this.work.createTaskFromFinding(
      ctx,
      params.projectId,
      params.findingId,
      meta,
    );
    void reply.status(result.created ? 201 : 200);
    return result;
  }

  @Get('releases')
  async listReleases(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(todayQuery) query: TodayQuery,
  ): Promise<{ items: ReleaseDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.work.listReleases(ctx, query.today) };
  }

  @Post('releases')
  async createRelease(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateReleaseRequestSchema)) body: CreateReleaseRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ release: ReleaseDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { release: await this.work.createRelease(ctx, body, meta) };
  }

  @Get('releases/:releaseId')
  async getRelease(
    @Auth() auth: RequestAuth,
    @Param(releaseParams) params: { orgId: string; releaseId: string },
    @Query(todayQuery) query: TodayQuery,
  ): Promise<{ release: ReleaseDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { release: await this.work.getRelease(ctx, params.releaseId, query.today) };
  }

  @Patch('releases/:releaseId')
  async updateRelease(
    @Auth() auth: RequestAuth,
    @Param(releaseParams) params: { orgId: string; releaseId: string },
    @Body(new ZodValidationPipe(UpdateReleaseRequestSchema)) body: UpdateReleaseRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ release: ReleaseDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { release: await this.work.updateRelease(ctx, params.releaseId, body, meta) };
  }

  // ───────────── LiveOps events ─────────────

  @RequiresModule('liveops')
  @Get('liveops/events')
  async listEvents(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(new ZodValidationPipe(LiveOpsEventListQuerySchema)) query: LiveOpsEventListQuery,
  ): Promise<{ items: LiveOpsEventDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.work.listEvents(ctx, query) };
  }

  @RequiresModule('liveops')
  @Post('liveops/events')
  async createEvent(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateLiveOpsEventRequestSchema)) body: CreateLiveOpsEventRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ event: LiveOpsEventDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { event: await this.work.createEvent(ctx, body, meta) };
  }

  @RequiresModule('liveops')
  @Get('liveops/events/:eventId')
  async getEvent(
    @Auth() auth: RequestAuth,
    @Param(eventParams) params: EventParams,
  ): Promise<{ event: LiveOpsEventDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { event: await this.work.getEvent(ctx, params.eventId) };
  }

  @RequiresModule('liveops')
  @Patch('liveops/events/:eventId')
  async updateEvent(
    @Auth() auth: RequestAuth,
    @Param(eventParams) params: EventParams,
    @Body(new ZodValidationPipe(UpdateLiveOpsEventRequestSchema)) body: UpdateLiveOpsEventRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ event: LiveOpsEventDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { event: await this.work.updateEvent(ctx, params.eventId, body, meta) };
  }

  @RequiresModule('liveops')
  @Post('liveops/events/:eventId/shift')
  @HttpCode(200)
  async shiftEvent(
    @Auth() auth: RequestAuth,
    @Param(eventParams) params: EventParams,
    @Body(new ZodValidationPipe(ShiftEventTasksRequestSchema)) body: ShiftEventTasksRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ event: LiveOpsEventDetailDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { event: await this.work.shiftEvent(ctx, params.eventId, body, meta) };
  }

  @RequiresModule('liveops')
  @Delete('liveops/events/:eventId')
  @HttpCode(204)
  async deleteEvent(
    @Auth() auth: RequestAuth,
    @Param(eventParams) params: EventParams,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.work.deleteEvent(ctx, params.eventId, meta);
  }
}
