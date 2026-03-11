/**
 * App Module - Root module
 */

import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD, APP_FILTER } from '@nestjs/core';
import { CoreModule } from './core/core.module.js';
import { DatabaseModule } from './database/database.module.js';
import { MarketModule } from './market/market.module.js';
import { MarketWebSocketModule } from './websocket/market.module.js';
import { SystemModule } from './system/system.module.js';
import { ApiModule } from './api/api.module.js';
import { PortfolioModule } from './portfolio/portfolio.module.js';
import { ScheduleModule } from '@nestjs/schedule';
import { DhanSyncService } from './services/dhan-sync.service.js';
import { SyncCron } from './services/sync.cron.js';
import { TokenCheckCron } from './services/token-check.cron.js';
import { ZoneCalculationService } from './services/zone-calculation.service.js';
import { ProfileModule } from './profile/profile.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { TradingModule } from './trading/trading.module.js';
import { ZonesModule } from './zones/zones.module.js';
import { AutomationModule } from './automation/automation.module.js';
import { StrategiesModule } from './strategies/strategies.module.js';
import { StrikeSelectionModule } from './strike-selection/strike-selection.module.js';
import { PremiumModule } from './premium/premium.module.js';
import { SlModule } from './sl/sl.module.js';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { MockPriceModule } from './mock-price/mock-price.module.js';
import { SessionsModule } from './sessions/sessions.module.js';
import { AppController } from './app.controller.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { CustomThrottlerGuard } from './common/guards/throttler.guard.js';
import { RedisModule } from './redis/redis.module.js';
import { ExecutionModule } from './execution/execution.module.js';
import { EngineModule } from './engine/engine.module.js';
import { TradesModule } from './trades/trades.module.js';

import { TradeExitService } from './services/trade-exit.service.js';

@Module({
  imports: [
    // Core module (shared services)
    CoreModule,
    // Database module (Supabase)
    DatabaseModule,
    // Rate limiting configuration
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60000, // 1 minute
        limit: 120, // 120 requests per minute
      },
    ]),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    MarketModule,
    MarketWebSocketModule, // WebSocket for real-time market data
    SystemModule,
    ApiModule,
    PortfolioModule,
    ProfileModule, // User profile management
    OrdersModule, // Orders management
    NotificationsModule, // Notifications management
    TradingModule, // Trading API health
    ZonesModule, // Zones API
    AutomationModule, // Phase 1 BOF Automation
    StrategiesModule, // Strategy Selection API
    StrikeSelectionModule, // Strike Selection Engine
    PremiumModule, // Premium Candle Fetch Engine
    SlModule, // Stop Loss Computation Engine
    SessionsModule, // Trading Session Management API
    RedisModule, // Global Redis Integration
    ExecutionModule, // Engine Precomputation API
    EngineModule, // Breakout Execution API
    TradesModule, // Trade Monitoring Engine
    ...(process.env.PRICE_MODE === 'MOCK' ? [MockPriceModule] : [])
  ],
  controllers: [AppController],
  providers: [
    // Global rate limiting guard
    {
      provide: APP_GUARD,
      useClass: CustomThrottlerGuard,
    },
    // Global exception filter
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    DhanSyncService,
    ZoneCalculationService,
    SyncCron,
    TokenCheckCron,
    TradeExitService,
  ],
})
export class AppModule { }


