import { Module } from '@nestjs/common';
import { IngestController } from './ingest.controller.js';
import { SdkController } from './sdk.controller.js';

@Module({ controllers: [IngestController, SdkController] })
export class AnalyticsIngestModule {}
