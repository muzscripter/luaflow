import { Module } from '@nestjs/common';
import { InsightsController, RobloxWebhookController } from './insights.controller.js';
import { GameMemoryController } from './game-memory.controller.js';
import { GameGoalsController } from './game-goals.controller.js';
import { HomeInsightsController } from './home-insights.controller.js';
import { PlaybookController } from './playbook.controller.js';

@Module({
  controllers: [
    InsightsController,
    RobloxWebhookController,
    PlaybookController,
    GameMemoryController,
    GameGoalsController,
    HomeInsightsController,
  ],
})
export class InsightsModule {}
