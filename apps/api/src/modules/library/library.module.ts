import { Module } from '@nestjs/common';
import { DocsController } from './docs.controller.js';
import { LibraryController } from './library.controller.js';

@Module({ controllers: [LibraryController, DocsController] })
export class LibraryModule {}
