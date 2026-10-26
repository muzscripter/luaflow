import { Module } from '@nestjs/common';
import { ScriptCheckController } from './script-check.controller.js';

@Module({ controllers: [ScriptCheckController] })
export class PublicModule {}
