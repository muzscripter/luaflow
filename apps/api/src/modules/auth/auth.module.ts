import { Module } from '@nestjs/common';
import { AccountChangeController } from './account-change.controller.js';
import { AuthController } from './auth.controller.js';
import { OAuthController } from './oauth.controller.js';
import { PasskeyController } from './passkey.controller.js';

@Module({
  controllers: [AuthController, AccountChangeController, OAuthController, PasskeyController],
})
export class AuthModule {}
