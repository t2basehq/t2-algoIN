import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { BreakoutController } from './breakout.controller.js';
import { BreakoutService } from './breakout.service.js';
import { BreakoutEngineListener } from './breakout.engine.listener.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';

import { BreakoutLockManager } from './breakout-lock.manager.js';
import { TradeCountLimiter } from './trade-count.limiter.js';
import { ZoneValidityChecker } from './zone-validity.checker.js';
import { ReverseBreakoutLogic } from './reverse-breakout.logic.js';
import { SessionDecisionService } from './session-decision.service.js';
import { ZonesModule } from '../zones/zones.module.js';
import { SessionsModule } from '../sessions/sessions.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';


@Module({
  imports: [DatabaseModule, RedisModule, MarketWebSocketModule, ZonesModule, SessionsModule, NotificationsModule],

  controllers: [BreakoutController],
  providers: [
    BreakoutService,
    BreakoutEngineListener,
    BreakoutLockManager,
    TradeCountLimiter,
    ZoneValidityChecker,
    ReverseBreakoutLogic,
    SessionDecisionService
  ],
})
export class EngineModule { }
