import { ExperimentsService } from '@luaflow/analytics';
import type { AuditLogService } from '@luaflow/audit-log';
import type { DatabaseClient } from '@luaflow/db';
import type { OrgsService } from '@luaflow/orgs';
import { Module } from '@nestjs/common';
import { AUDIT_LOG, DATABASE, ORGS, STUDIO_EXPERIMENTS } from '../../common/tokens.js';
import { StudioAgentsController } from './studio-agents.controller.js';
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
  ],
  providers: [
    {
      provide: STUDIO_EXPERIMENTS,
      inject: [DATABASE, ORGS, AUDIT_LOG],
      useFactory: (db: DatabaseClient, orgs: OrgsService, audit: AuditLogService) =>
        new ExperimentsService(db, orgs, audit),
    },
  ],
})
export class StudioModule {}
