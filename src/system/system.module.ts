/**
 * System Module
 */

import { Module } from '@nestjs/common';
import { SystemController } from './system.controller.js';
import { CoreModule } from '../core/core.module.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [CoreModule, DatabaseModule],
  controllers: [SystemController],
})
export class SystemModule {}

