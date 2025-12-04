/**
 * Portfolio Module
 */

import { Module } from '@nestjs/common';
import { PortfolioController, PositionsController } from './portfolio.controller.js';
import { CoreModule } from '../core/core.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { PortfolioService } from '../services/portfolio.service.js';

@Module({
  imports: [CoreModule, DatabaseModule],
  controllers: [PortfolioController, PositionsController],
  providers: [PortfolioService],
  exports: [PortfolioService],
})
export class PortfolioModule {}

