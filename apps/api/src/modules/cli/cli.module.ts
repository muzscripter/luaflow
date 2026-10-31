import { Module } from '@nestjs/common';
import { CliLoginController } from './cli-login.controller.js';
import { CliController } from './cli.controller.js';

@Module({ controllers: [CliController, CliLoginController] })
export class CliModule {}
