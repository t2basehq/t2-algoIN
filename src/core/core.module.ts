/**
 * Core Module - Shared services and providers
 */

import { Module, Global } from '@nestjs/common';
import { CacheService } from '../services/cache.service.js';
import { MarketService } from '../services/market.service.js';
import { DhanHQWebSocketService } from '../services/dhanhq-websocket.service.js';
import { CacheInterceptor } from '../common/interceptors/cache.interceptor.js';
import { APP_INTERCEPTOR } from '@nestjs/core';

@Global()
@Module({
  providers: [
    CacheService,
    MarketService,
    DhanHQWebSocketService,
    {
      provide: APP_INTERCEPTOR,
      useClass: CacheInterceptor,
    },
  ],
  exports: [CacheService, MarketService, DhanHQWebSocketService],
})
export class CoreModule {}

