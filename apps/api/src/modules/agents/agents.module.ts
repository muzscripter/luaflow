import { Module } from '@nestjs/common';
import { AgentsController } from './agents.controller.js';
import { AgentTeamController } from './team.controller.js';

@Module({ controllers: [AgentsController, AgentTeamController] })
export class AgentsModule {}
