import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { OAuthController } from './oauth.controller.js';

@Module({ controllers: [AuthController, OAuthController] })
export class AuthModule {}
