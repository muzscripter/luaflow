import { Module } from '@nestjs/common';
import { GameHealthController } from './game-health.controller.js';

@Module({ controllers: [GameHealthController] })
export class GameHealthModule {}
