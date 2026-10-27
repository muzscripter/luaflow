import { Module } from '@nestjs/common';
import { InboxController } from './inbox.controller.js';
import { TrustAdminController } from './trust-admin.controller.js';
import { TrustController } from './trust.controller.js';

@Module({ controllers: [TrustController, TrustAdminController, InboxController] })
export class TrustModule {}
