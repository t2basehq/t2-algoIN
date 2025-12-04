/**
 * Orders Module
 */

import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller.js';
import { CoreModule } from '../core/core.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { OrdersService } from '../services/orders.service.js';

@Module({
  imports: [CoreModule, DatabaseModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}

