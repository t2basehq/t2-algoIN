import { Module } from '@nestjs/common';
import { MarketController } from './market.controller.js';
import { CoreModule } from '../core/core.module.js';
import { MarketService } from '../services/market.service.js';
import { DhanHistoricalService } from '../services/dhan-historical.service.js';
import { InstrumentSyncService } from '../services/instrument-sync.service.js';
import { InstrumentSyncCron } from '../services/instrument-sync.cron.js';

@Module({
  imports: [CoreModule],
  controllers: [MarketController],
  providers: [InstrumentSyncService, InstrumentSyncCron],
  exports: [InstrumentSyncService],
})
export class MarketModule { }

