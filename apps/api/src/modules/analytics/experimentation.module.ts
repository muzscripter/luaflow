import {
  ExperimentsService,
  RemoteConfigResolver,
  RemoteConfigsService,
  SegmentsService,
} from '@luaflow/analytics';
import type { AuditLogService } from '@luaflow/audit-log';
import type { FeatureLimits } from '@luaflow/billing';
import type { DatabaseClient } from '@luaflow/db';
import type { OrgsService } from '@luaflow/orgs';
import { Module } from '@nestjs/common';
import {
  AUDIT_LOG,
  CONFIG_RESOLVER,
  DATABASE,
  EXPERIMENTS,
  ORGS,
  REMOTE_CONFIGS,
  SEGMENTS,
  FEATURE_LIMITS,
} from '../../common/tokens.js';
import { RemoteConfigsController } from './configs.controller.js';
import { ExperimentsController } from './experiments.controller.js';
import { SegmentsController } from './segments.controller.js';

const deps = [DATABASE, ORGS, AUDIT_LOG];

/**
 * Segments, experiments and remote configs. Self-contained so it can sit next to the analytics
 * query module. CONFIG_RESOLVER is exported for the SDK ingest controller (/v1/ingest/resolve).
 */
@Module({
  controllers: [SegmentsController, ExperimentsController, RemoteConfigsController],
  providers: [
    {
      provide: SEGMENTS,
      inject: deps,
      useFactory: (db: DatabaseClient, orgs: OrgsService, audit: AuditLogService) =>
        new SegmentsService(db, orgs, audit),
    },
    {
      provide: EXPERIMENTS,
      inject: [...deps, FEATURE_LIMITS],
      useFactory: (
        db: DatabaseClient,
        orgs: OrgsService,
        audit: AuditLogService,
        limits: FeatureLimits,
      ) => new ExperimentsService(db, orgs, audit, limits),
    },
    {
      provide: REMOTE_CONFIGS,
      inject: deps,
      useFactory: (db: DatabaseClient, orgs: OrgsService, audit: AuditLogService) =>
        new RemoteConfigsService(db, orgs, audit),
    },
    {
      provide: CONFIG_RESOLVER,
      inject: [DATABASE],
      useFactory: (db: DatabaseClient) => new RemoteConfigResolver(db),
    },
  ],
  exports: [CONFIG_RESOLVER],
})
export class ExperimentationModule {}
