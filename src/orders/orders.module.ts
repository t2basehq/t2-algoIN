/**
 * Orders Module
 */

import { Module, forwardRef, OnModuleInit } from '@nestjs/common';
import { OrdersController } from './orders.controller.js';
import { CoreModule } from '../core/core.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { OrdersService } from '../services/orders.service.js';
import { OrdersPollingService } from '../services/orders-polling.service.js';
import { MarketFeedWorkerService } from '../services/market-feed-worker.service.js';
import { HealthService } from '../services/health.service.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';
import { MarketGateway } from '../websocket/market.gateway.js';

@Module({
    imports: [
        CoreModule,
        DatabaseModule,
        forwardRef(() => MarketWebSocketModule),
    ],
    controllers: [OrdersController],
    providers: [OrdersService, OrdersPollingService],
    exports: [OrdersService, OrdersPollingService],
})
export class OrdersModule implements OnModuleInit {
    constructor(
        private readonly ordersPollingService: OrdersPollingService,
        private readonly marketGateway: MarketGateway,
        private readonly ordersService: OrdersService,
        private readonly marketFeedWorkerService: MarketFeedWorkerService,
        private readonly healthService: HealthService,
    ) {}

    onModuleInit() {
        // Wire up the services to avoid circular dependency
        this.marketGateway.setOrdersPollingService(this.ordersPollingService);
        // Set MarketFeedWorkerService in OrdersService after initialization
        this.ordersService.setMarketFeedWorkerService(
            this.marketFeedWorkerService,
        );
        // Set OrdersService in MarketFeedWorkerService for TP1 auto-sell
        this.marketFeedWorkerService.setOrdersService(this.ordersService);
        // Set HealthService in OrdersPollingService after initialization
        this.ordersPollingService.setHealthService(this.healthService);
        // Set OrdersPollingService in HealthService after initialization
        this.healthService.setOrdersPollingService(this.ordersPollingService);
    }
}
