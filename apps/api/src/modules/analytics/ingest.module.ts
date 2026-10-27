import { Module } from '@nestjs/common';
import { ExperimentationModule } from './experimentation.module.js';
import { GameFeedbackController } from './game-feedback.controller.js';
import { IngestController } from './ingest.controller.js';
import { SdkController } from './sdk.controller.js';

@Module({
  imports: [ExperimentationModule],
  controllers: [IngestController, SdkController, GameFeedbackController],
})
export class AnalyticsIngestModule {}
