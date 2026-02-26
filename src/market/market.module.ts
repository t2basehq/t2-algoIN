import { Module } from '@nestjs/common';
import { MarketController } from './market.controller.js';
import { CoreModule } from '../core/core.module.js';
import { MarketService } from '../services/market.service.js';
import { DhanHistoricalService } from '../services/dhan-historical.service.js';

@Module({
  imports: [CoreModule],
  controllers: [MarketController],
  providers: [],
})
export class MarketModule { }

