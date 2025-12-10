/**
 * System Module
 */

import { Module } from '@nestjs/common';
import { SystemController } from './system.controller.js';
import { CoreModule } from '../core/core.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';

@Module({
  imports: [CoreModule, DatabaseModule, MarketWebSocketModule],
  controllers: [SystemController],
})
export class SystemModule {}

