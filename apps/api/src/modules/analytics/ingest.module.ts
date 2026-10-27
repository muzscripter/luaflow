import { Module } from '@nestjs/common';
import { ExperimentationModule } from './experimentation.module.js';
import { IngestController } from './ingest.controller.js';
import { SdkController } from './sdk.controller.js';

@Module({ imports: [ExperimentationModule], controllers: [IngestController, SdkController] })
export class AnalyticsIngestModule {}
