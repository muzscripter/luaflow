import { Module } from '@nestjs/common';
import { GameTeamsController } from './game-teams.controller.js';
import { OrgsController } from './orgs.controller.js';

@Module({ controllers: [OrgsController, GameTeamsController] })
export class OrgsModule {}
