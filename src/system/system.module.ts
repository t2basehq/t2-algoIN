/**
 * System Module
 */

import { Module } from '@nestjs/common';
import { SystemController } from './system.controller.js';
import { InstrumentController } from './instrument.controller.js';
import { CoreModule } from '../core/core.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';
import { MarketModule } from '../market/market.module.js';

@Module({
  imports: [CoreModule, DatabaseModule, MarketWebSocketModule, MarketModule],
  controllers: [SystemController, InstrumentController],
})
export class SystemModule {}

