/**
 * Legacy API Module - Backward compatibility
 */

import { Module } from '@nestjs/common';
import { ApiController } from './api.controller.js';
import { CoreModule } from '../core/core.module.js';

@Module({
  imports: [CoreModule],
  controllers: [ApiController],
})
export class ApiModule {}

