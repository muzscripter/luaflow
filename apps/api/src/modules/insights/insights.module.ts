import { Module } from '@nestjs/common';
import { InsightsController, RobloxWebhookController } from './insights.controller.js';

@Module({ controllers: [InsightsController, RobloxWebhookController] })
export class InsightsModule {}
