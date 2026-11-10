import { Module } from '@nestjs/common';
import { FundingController } from './funding.controller.js';
import { RevenueController } from './revenue.controller.js';

@Module({ controllers: [FundingController, RevenueController] })
export class FundingModule {}
