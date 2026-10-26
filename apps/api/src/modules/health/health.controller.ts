import type { DatabaseClient } from '@luaflow/db';
import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Public } from '../../common/decorators.js';
import { DATABASE } from '../../common/tokens.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(DATABASE) private readonly db: DatabaseClient) {}

  @Public()
  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Public()
  @Get('ready')
  async ready(@Res({ passthrough: true }) reply: FastifyReply) {
    let db: 'ok' | 'fail' = 'ok';
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      db = 'fail';
    }
    const ok = db === 'ok';
    void reply.status(ok ? 200 : 503);
    return { status: ok ? 'ok' : 'degraded', checks: { db } };
  }
}
