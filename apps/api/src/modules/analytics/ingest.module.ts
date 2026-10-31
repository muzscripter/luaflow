import { Module } from '@nestjs/common';
import { ExperimentationModule } from './experimentation.module.js';
import { GameFeedbackController } from './game-feedback.controller.js';
import { IngestController } from './ingest.controller.js';
import { SdkController, SdkUpdatesController } from './sdk.controller.js';

@Module({
  imports: [ExperimentationModule],
  controllers: [IngestController, SdkController, SdkUpdatesController, GameFeedbackController],
})
export class AnalyticsIngestModule {}
