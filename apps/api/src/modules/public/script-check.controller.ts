import {
  ScriptCheckRequestSchema,
  type ScriptCheckRequest,
  type ScriptCheckResponse,
} from '@luaflow/contracts';
import { ENGINE_VERSION, runAudit, type ProjectSnapshot } from '@luaflow/guardian';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { Public } from '../../common/decorators.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const PATH_FOR: Record<ScriptCheckRequest['scriptClass'], string> = {
  Script: 'ServerScriptService.Script',
  LocalScript: 'StarterPlayer.StarterPlayerScripts.LocalScript',
  ModuleScript: 'ReplicatedStorage.ModuleScript',
};

export const scriptCheckRateLimit = {
  max: 15,
  timeWindow: '1 minute',
  keyGenerator: (request: FastifyRequest) => `script-check:${request.ip}`,
};

/**
 * Website demo: runs Guardian on a single pasted script. Stateless and anonymous; the source is
 * analyzed in memory and never stored or logged.
 */
@Controller('public')
export class ScriptCheckController {
  @Public()
  @Post('script-check')
  @HttpCode(200)
  @RouteConfig({ rateLimit: scriptCheckRateLimit })
  check(
    @Body(new ZodValidationPipe(ScriptCheckRequestSchema)) body: ScriptCheckRequest,
  ): ScriptCheckResponse {
    const path = PATH_FOR[body.scriptClass];
    const project: ProjectSnapshot = {
      format: 'luau-files',
      instances: [],
      scripts: [
        {
          id: 'demo',
          className: body.scriptClass,
          name: path.split('.').at(-1) ?? 'Script',
          path,
          side:
            body.scriptClass === 'LocalScript'
              ? 'client'
              : body.scriptClass === 'Script'
                ? 'server'
                : 'shared',
          disabled: false,
          source: body.source,
        },
      ],
      warnings: [],
    };
    const report = runAudit(project);
    return {
      engineVersion: ENGINE_VERSION,
      durationMs: report.durationMs,
      findings: report.findings.map((f) => ({
        ruleId: f.ruleId,
        severity: f.severity.toUpperCase() as ScriptCheckResponse['findings'][number]['severity'],
        confidence:
          f.confidence.toUpperCase() as ScriptCheckResponse['findings'][number]['confidence'],
        category: f.category,
        title: f.title,
        description: f.message,
        impact: f.impact,
        line: f.location?.line ?? null,
        recommendation: f.recommendation,
      })),
    };
  }
}
