/**
 * Core Module - Shared services and providers
 */

import { Module, Global, forwardRef, OnModuleInit } from '@nestjs/common';
import { CacheService } from '../services/cache.service.js';
import { MarketService } from '../services/market.service.js';
import { DhanHQWebSocketService } from '../services/dhanhq-websocket.service.js';
import { TickStreamService } from '../services/tick-stream.service.js';
import { SwingEventsService } from '../services/swing-events.service.js';
import { MarketFeedWorkerService } from '../services/market-feed-worker.service.js';
import { HealthService } from '../services/health.service.js';
import { TelegramNotificationService } from '../services/telegram-notification.service.js';
import { DhanHistoricalService } from '../services/dhan-historical.service.js';
import { ZoneCalculationService } from '../services/zone-calculation.service.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';
import { CacheInterceptor } from '../common/interceptors/cache.interceptor.js';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { DhanAuthService } from '../services/dhan-auth.service.js';
import { SyncStateService } from '../services/sync-state.service.js';

@Global()
@Module({
    imports: [forwardRef(() => MarketWebSocketModule)],
    providers: [
        CacheService,
        MarketService,
        DhanHQWebSocketService,
        TickStreamService,
        SwingEventsService,
        MarketFeedWorkerService,
        HealthService,
        TelegramNotificationService,
        DhanHistoricalService,
        ZoneCalculationService,
        DhanAuthService,
        SyncStateService,
        {
            provide: APP_INTERCEPTOR,
            useClass: CacheInterceptor,
        },
    ],
    exports: [
        CacheService,
        MarketService,
        DhanHQWebSocketService,
        TickStreamService,
        SwingEventsService,
        MarketFeedWorkerService,
        HealthService,
        TelegramNotificationService,
        DhanHistoricalService,
        ZoneCalculationService,
        DhanAuthService,
        SyncStateService,
    ],
})
export class CoreModule implements OnModuleInit {
    constructor(
        private readonly healthService: HealthService,
        private readonly marketFeedWorkerService: MarketFeedWorkerService,
    ) { }

    onModuleInit() {
        // Wire up services to avoid circular dependencies
        // Set MarketFeedWorkerService in HealthService after initialization
        this.healthService.setMarketFeedWorkerService(this.marketFeedWorkerService);
        // Set HealthService in MarketFeedWorkerService after initialization
        this.marketFeedWorkerService.setHealthService(this.healthService);
    }
}
