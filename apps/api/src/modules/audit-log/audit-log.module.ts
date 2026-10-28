import { Module } from '@nestjs/common';
import { AuditLogController } from './audit-log.controller.js';
import { LogsController } from './logs.controller.js';

@Module({ controllers: [AuditLogController, LogsController] })
export class AuditLogModule {}
