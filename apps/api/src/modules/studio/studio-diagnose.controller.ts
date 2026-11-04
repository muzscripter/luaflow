import { DIAGNOSE_KINDS } from '@luaflow/playbook';
import type { McpServer } from '@luaflow/mcp';
import { PLUGIN_VERSION_HEADER, type StudioLinkService } from '@luaflow/studio';
import { Body, Controller, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Public } from '../../common/decorators.js';
import { perBearerKey } from '../../common/rate-limits.js';
import { MCP, STUDIO } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

/** The game comes from the plugin's sign-in, so the plugin sends only the question. */
const StudioDiagnoseSchema = z
  .object({
    question: z.string().trim().min(3).max(500),
    focus: z.enum(DIAGNOSE_KINDS).optional(),
  })
  .strict();
type StudioDiagnoseInput = z.infer<typeof StudioDiagnoseSchema>;

/**
 * The analyst's first pass (`diagnose_game`) for the plugin's built-in assistant, on the game the
 * plugin is signed in to. Same tool, same permission check (`analytics.read`) and same read-only
 * result as over MCP; next steps are drafts for a person.
 */
@Controller()
export class StudioDiagnoseController {
  constructor(
    @Inject(STUDIO) private readonly studio: StudioLinkService,
    @Inject(MCP) private readonly mcp: McpServer,
  ) {}

  @Public()
  @Post('studio/diagnose')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async diagnose(
    @Req() request: FastifyRequest,
    @Body(new ZodValidationPipe(StudioDiagnoseSchema)) body: StudioDiagnoseInput,
  ): Promise<unknown> {
    const header = request.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice(7).trim()
        : undefined;
    const reported = request.headers[PLUGIN_VERSION_HEADER];
    const principal = await this.studio.authenticate(
      token,
      typeof reported === 'string' ? reported : undefined,
    );
    return this.mcp.runRead(
      { ctx: principal.ctx, source: principal.label, tokenId: null },
      'diagnose_game',
      {
        projectId: principal.project.id,
        question: body.question,
        ...(body.focus ? { focus: body.focus } : {}),
      },
    );
  }
}
