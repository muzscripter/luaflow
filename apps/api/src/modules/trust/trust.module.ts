import { Module } from '@nestjs/common';
import { TrustAdminController } from './trust-admin.controller.js';
import { TrustController } from './trust.controller.js';

@Module({ controllers: [TrustController, TrustAdminController] })
export class TrustModule {}
