import { Module } from '@nestjs/common';
import { InsightsController, RobloxWebhookController } from './insights.controller.js';
import { GameMemoryController } from './game-memory.controller.js';
import { PlaybookController } from './playbook.controller.js';

@Module({
  controllers: [
    InsightsController,
    RobloxWebhookController,
    PlaybookController,
    GameMemoryController,
  ],
})
export class InsightsModule {}
