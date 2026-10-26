import { Module } from '@nestjs/common';
import { ScriptCheckController } from './script-check.controller.js';
import { SiteController } from './site.controller.js';

@Module({ controllers: [ScriptCheckController, SiteController] })
export class PublicModule {}
