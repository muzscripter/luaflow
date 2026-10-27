import type { IngestService } from '@luaflow/analytics';
import { AppError, IngestBatchSchema, type IngestResultDto } from '@luaflow/contracts';
import { Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { Public } from '../../common/decorators.js';
import { perIdentityKey } from '../../common/rate-limits.js';
import { ANALYTICS_INGEST } from '../../common/tokens.js';

function bearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : undefined;
}

/**
 * Game servers running the ShipLua SDK. Authenticated by the ingest key only (no cookie, no
 * Origin), rate limited per key. A valid key with a malformed batch is answered 400 and the
 * refusal is counted, so the SDK status page can show what went wrong.
 */
@Controller('ingest')
export class IngestController {
  constructor(@Inject(ANALYTICS_INGEST) private readonly ingest: IngestService) {}

  @Public()
  @Get('ping')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perIdentityKey } })
  async ping(@Req() request: FastifyRequest) {
    const principal = await this.ingest.authenticate(bearer(request));
    return { ok: true, projectId: principal.projectId, environment: principal.environment };
  }

  @Public()
  @Post('events')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 120, timeWindow: '1 minute', keyGenerator: perIdentityKey } })
  async events(@Req() request: FastifyRequest): Promise<IngestResultDto> {
    const principal = await this.ingest.authenticate(bearer(request));
    const parsed = IngestBatchSchema.safeParse(request.body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue?.path.join('.') || 'batch';
      await this.ingest.rejectBatch(principal, `batch:${where}`.slice(0, 64), {
        message: issue?.message.slice(0, 200) ?? null,
      });
      throw new AppError('validation_failed', `The batch is not valid (${where}).`);
    }
    return this.ingest.ingest(principal, parsed.data);
  }
}
