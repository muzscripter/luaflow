import { InsightMetricIdSchema } from '@luaflow/contracts';
import { KNOWLEDGE_DOMAIN_IDS, KNOWLEDGE_GENRES, knowledgeAnswer } from '@luaflow/playbook';
import { PLUGIN_VERSION_HEADER, type StudioLinkService } from '@luaflow/studio';
import { Body, Controller, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Public } from '../../common/decorators.js';
import { perBearerKey } from '../../common/rate-limits.js';
import { STUDIO } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

/** Same input as the `search_knowledge` MCP tool. */
const KnowledgeSearchSchema = z
  .object({
    query: z.string().trim().max(300).optional(),
    domain: z.enum(KNOWLEDGE_DOMAIN_IDS).optional(),
    genre: z.enum(KNOWLEDGE_GENRES).optional(),
    metric: InsightMetricIdSchema.optional(),
    limit: z.number().int().min(1).max(15).optional(),
  })
  .strict();
type KnowledgeSearchInput = z.infer<typeof KnowledgeSearchSchema>;

/**
 * The Roblox knowledge base for the plugin's built-in assistant (the person's own Claude key),
 * which cannot reach the MCP server. Entries are static, sourced guidance with no studio data,
 * so a valid plugin token is all it needs.
 */
@Controller()
export class StudioKnowledgeController {
  constructor(@Inject(STUDIO) private readonly studio: StudioLinkService) {}

  @Public()
  @Post('studio/knowledge')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: perBearerKey } })
  async search(
    @Req() request: FastifyRequest,
    @Body(new ZodValidationPipe(KnowledgeSearchSchema)) body: KnowledgeSearchInput,
  ): Promise<ReturnType<typeof knowledgeAnswer>> {
    const header = request.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice(7).trim()
        : undefined;
    const reported = request.headers[PLUGIN_VERSION_HEADER];
    await this.studio.authenticate(token, typeof reported === 'string' ? reported : undefined);
    return knowledgeAnswer(body);
  }
}
