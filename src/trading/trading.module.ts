/**
 * Trading Module
 */

import { Module } from '@nestjs/common';
import { TradingController } from './trading.controller.js';
import { CoreModule } from '../core/core.module.js';

@Module({
  imports: [CoreModule],
  controllers: [TradingController],
})
export class TradingModule {}



