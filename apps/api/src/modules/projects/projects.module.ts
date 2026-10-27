import { Module } from '@nestjs/common';
import { ExperienceCandidatesController } from './experience-candidates.controller.js';
import { ProjectsController } from './projects.controller.js';

@Module({ controllers: [ProjectsController, ExperienceCandidatesController] })
export class ProjectsModule {}
