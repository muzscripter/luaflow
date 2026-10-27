import { Module } from '@nestjs/common';
import { AnalyticsQueryController } from './analytics-query.controller.js';

@Module({ controllers: [AnalyticsQueryController] })
export class AnalyticsModule {}
