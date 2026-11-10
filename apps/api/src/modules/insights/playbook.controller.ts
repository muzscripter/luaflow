import {
  PlaybookItemParamsSchema,
  ProjectParamsSchema,
  SetPlaybookAnswerRequestSchema,
  type PlaybookCheckDto,
  type SetPlaybookAnswerRequest,
} from '@luaflow/contracts';
import type { PlaybookService } from '@luaflow/health';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Delete, Get, Inject, Param, Put } from '@nestjs/common';
import { Auth } from '../../common/decorators.js';
import { RequiresModule } from '../../common/module.guard.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ORGS, PLAYBOOK } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const projectParams = new ZodValidationPipe(ProjectParamsSchema);

/** The game design playbook check for one game, and the team's answers about the game. */
@RequiresModule('playbook')
@Controller('orgs/:orgId/projects/:projectId/playbook')
export class PlaybookController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(PLAYBOOK) private readonly playbook: PlaybookService,
  ) {}

  @Get()
  async check(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
  ): Promise<PlaybookCheckDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.playbook.check(ctx, params.projectId);
  }

  @Put('answers')
  async answer(
    @Auth() auth: RequestAuth,
    @Param(projectParams) params: { orgId: string; projectId: string },
    @Body(new ZodValidationPipe(SetPlaybookAnswerRequestSchema)) body: SetPlaybookAnswerRequest,
  ): Promise<PlaybookCheckDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.playbook.answer(ctx, params.projectId, body);
  }

  /** Dismisses the AI's suggested answer for one question; the question stays unanswered. */
  @Delete('suggestions/:itemId')
  async dismiss(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(PlaybookItemParamsSchema))
    params: { orgId: string; projectId: string; itemId: string },
  ): Promise<PlaybookCheckDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.playbook.dismissSuggestion(ctx, params.projectId, params.itemId);
  }
}
