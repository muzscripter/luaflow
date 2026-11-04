import { ExperimentsService } from '@luaflow/analytics';
import type { AuditLogService } from '@luaflow/audit-log';
import type { FeatureLimits } from '@luaflow/billing';
import type { DatabaseClient } from '@luaflow/db';
import type { OrgsService } from '@luaflow/orgs';
import { Module } from '@nestjs/common';
import {
  AUDIT_LOG,
  DATABASE,
  FEATURE_LIMITS,
  ORGS,
  STUDIO_EXPERIMENTS,
} from '../../common/tokens.js';
import { StudioAgentsController } from './studio-agents.controller.js';
import { StudioDiagnoseController } from './studio-diagnose.controller.js';
import { StudioKnowledgeController } from './studio-knowledge.controller.js';
import { StudioLiveController } from './studio-live.controller.js';
import { StudioSetupController } from './studio-setup.controller.js';
import { StudioController } from './studio.controller.js';

@Module({
  controllers: [
    StudioController,
    StudioSetupController,
    StudioAgentsController,
    StudioLiveController,
    StudioKnowledgeController,
    StudioDiagnoseController,
  ],
  providers: [
    {
      provide: STUDIO_EXPERIMENTS,
      inject: [DATABASE, ORGS, AUDIT_LOG, FEATURE_LIMITS],
      useFactory: (
        db: DatabaseClient,
        orgs: OrgsService,
        audit: AuditLogService,
        limits: FeatureLimits,
      ) => new ExperimentsService(db, orgs, audit, limits),
    },
  ],
})
export class StudioModule {}
