import { Module } from '@nestjs/common';
import { ApprovalsController } from './approvals.controller.js';
import { McpController } from './mcp.controller.js';

@Module({ controllers: [McpController, ApprovalsController] })
export class McpModule {}
