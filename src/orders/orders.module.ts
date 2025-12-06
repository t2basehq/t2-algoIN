/**
 * Orders Module
 */

import { Module, forwardRef, OnModuleInit } from '@nestjs/common';
import { OrdersController } from './orders.controller.js';
import { CoreModule } from '../core/core.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { OrdersService } from '../services/orders.service.js';
import { OrdersPollingService } from '../services/orders-polling.service.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';
import { MarketGateway } from '../websocket/market.gateway.js';

@Module({
  imports: [CoreModule, DatabaseModule, forwardRef(() => MarketWebSocketModule)],
  controllers: [OrdersController],
  providers: [OrdersService, OrdersPollingService],
  exports: [OrdersService, OrdersPollingService],
})
export class OrdersModule implements OnModuleInit {
  constructor(
    private readonly ordersPollingService: OrdersPollingService,
    private readonly marketGateway: MarketGateway,
  ) {}

  onModuleInit() {
    // Wire up the services to avoid circular dependency
    this.marketGateway.setOrdersPollingService(this.ordersPollingService);
  }
}

