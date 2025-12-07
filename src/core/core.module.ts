/**
 * Core Module - Shared services and providers
 */

import { Module, Global, forwardRef } from '@nestjs/common';
import { CacheService } from '../services/cache.service.js';
import { MarketService } from '../services/market.service.js';
import { DhanHQWebSocketService } from '../services/dhanhq-websocket.service.js';
import { SwingEventsService } from '../services/swing-events.service.js';
import { MarketFeedWorkerService } from '../services/market-feed-worker.service.js';
import { TelegramNotificationService } from '../services/telegram-notification.service.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';
import { CacheInterceptor } from '../common/interceptors/cache.interceptor.js';
import { APP_INTERCEPTOR } from '@nestjs/core';

@Global()
@Module({
    imports: [forwardRef(() => MarketWebSocketModule)],
    providers: [
        CacheService,
        MarketService,
        DhanHQWebSocketService,
        SwingEventsService,
        MarketFeedWorkerService,
        TelegramNotificationService,
        {
            provide: APP_INTERCEPTOR,
            useClass: CacheInterceptor,
        },
    ],
    exports: [
        CacheService,
        MarketService,
        DhanHQWebSocketService,
        SwingEventsService,
        MarketFeedWorkerService,
        TelegramNotificationService,
    ],
})
export class CoreModule {}
