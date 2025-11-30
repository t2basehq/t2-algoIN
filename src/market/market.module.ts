/**
 * Market Module
 */

import { Module } from '@nestjs/common';
import { MarketController } from './market.controller.js';
import { CoreModule } from '../core/core.module.js';

@Module({
  imports: [CoreModule],
  controllers: [MarketController],
})
export class MarketModule {}

