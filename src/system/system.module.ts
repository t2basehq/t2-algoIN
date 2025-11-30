/**
 * System Module
 */

import { Module } from '@nestjs/common';
import { SystemController } from './system.controller.js';
import { CoreModule } from '../core/core.module.js';

@Module({
  imports: [CoreModule],
  controllers: [SystemController],
})
export class SystemModule {}

