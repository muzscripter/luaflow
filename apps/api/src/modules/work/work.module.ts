import { Module } from '@nestjs/common';
import { WorkSessionsController } from './work-sessions.controller.js';
import { WorkController } from './work.controller.js';

@Module({ controllers: [WorkController, WorkSessionsController] })
export class WorkModule {}
