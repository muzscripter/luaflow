import { Module } from '@nestjs/common';
import { MarketWatchController } from './market-watch.controller.js';
import { MarketController } from './market.controller.js';

@Module({ controllers: [MarketController, MarketWatchController] })
export class MarketModule {}
