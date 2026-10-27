import {
  CreateGameMemoryRequestSchema,
  GameMemoryParamsSchema,
  ProjectParamsSchema,
  UpdateGameMemoryRequestSchema,
  type CreateGameMemoryRequest,
  type GameMemoryDto,
  type GameMemoryListDto,
  type UpdateGameMemoryRequest,
} from '@luaflow/contracts';
import type { GameMemoryService } from '@luaflow/health';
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
import { Auth } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { GAME_MEMORY, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);
const memoryParams = new ZodValidationPipe(GameMemoryParamsSchema);
type MemoryParams = { orgId: string; projectId: string; memoryId: string };

/** What the AI remembers about one game: decisions, ideas tried, things to avoid, facts. */
@Controller('orgs/:orgId/projects/:projectId/memory')
export class GameMemoryController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(GAME_MEMORY) private readonly memory: GameMemoryService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<GameMemoryListDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.memory.list(ctx, params.projectId) };
  }

  @Post()
  async create(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(CreateGameMemoryRequestSchema)) body: CreateGameMemoryRequest,
  ): Promise<GameMemoryDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.memory.create(ctx, params.projectId, body);
  }

  @Patch(':memoryId')
  async update(
    @Auth() auth: RequestAuth,
    @Param(memoryParams) params: MemoryParams,
    @Body(new ZodValidationPipe(UpdateGameMemoryRequestSchema)) body: UpdateGameMemoryRequest,
  ): Promise<GameMemoryDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.memory.update(ctx, params.projectId, params.memoryId, body);
  }

  @Delete(':memoryId')
  @HttpCode(204)
  async remove(
    @Auth() auth: RequestAuth,
    @Param(memoryParams) params: MemoryParams,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.memory.remove(ctx, params.projectId, params.memoryId);
  }
}
