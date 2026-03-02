/**
 * System Module
 */

import { Module } from '@nestjs/common';
import { SystemController } from './system.controller.js';
import { InstrumentController } from './instrument.controller.js';
import { SystemInstrumentsController } from './system-instruments.controller.js';
import { SystemInstrumentsService } from './system-instruments.service.js';
import { CoreModule } from '../core/core.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';
import { MarketModule } from '../market/market.module.js';

@Module({
  imports: [CoreModule, DatabaseModule, MarketWebSocketModule, MarketModule],
  controllers: [SystemController, InstrumentController, SystemInstrumentsController],
  providers: [SystemInstrumentsService],
})
export class SystemModule {}

