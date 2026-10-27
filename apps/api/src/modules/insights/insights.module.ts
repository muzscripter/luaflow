import { Module } from '@nestjs/common';
import { InsightsController, RobloxWebhookController } from './insights.controller.js';
import { PlaybookController } from './playbook.controller.js';

@Module({ controllers: [InsightsController, RobloxWebhookController, PlaybookController] })
export class InsightsModule {}
