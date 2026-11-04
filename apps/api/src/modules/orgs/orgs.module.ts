import { Module } from '@nestjs/common';
import { GameTeamsController } from './game-teams.controller.js';
import { StudioModulesController } from './modules.controller.js';
import { OrgsController } from './orgs.controller.js';

@Module({ controllers: [OrgsController, GameTeamsController, StudioModulesController] })
export class OrgsModule {}
