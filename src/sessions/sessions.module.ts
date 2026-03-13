import { Module } from '@nestjs/common';
import { SessionsController } from './sessions.controller.js';
import { SessionsService } from './sessions.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { SessionStateManager } from './session-state.manager.js';
import { SessionRuntimeService } from './session-runtime.service.js';
import { SessionResetHandler } from './session-reset.handler.js';
import { DhanSyncService } from '../services/dhan-sync.service.js';
import { SessionEngineListener } from './session.engine.listener.js';
import { MarketDataListener } from './market-data.listener.js';
import { ZoneCalculationService } from '../services/zone-calculation.service.js';
import { BreakoutEngineService } from './breakout-engine.service.js';
import { StrikeSelectionModule } from '../strike-selection/strike-selection.module.js';
import { PremiumModule } from '../premium/premium.module.js';
import { SlModule } from '../sl/sl.module.js';
import { CoreModule } from '../core/core.module.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';
import { ExecutionModule } from '../execution/execution.module.js';
import { AutomationWebsocketModule } from '../automation/websocket/automation-websocket.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';


@Module({
    imports: [StrikeSelectionModule, PremiumModule, SlModule, CoreModule, MarketWebSocketModule, ExecutionModule, AutomationWebsocketModule, NotificationsModule],

    controllers: [SessionsController],
    providers: [
        SessionsService,
        DhanSyncService,
        SessionEngineListener,
        MarketDataListener,
        ZoneCalculationService,
        BreakoutEngineService,
        SessionStateManager,
        SessionRuntimeService,
        SessionResetHandler
    ],
    exports: [SessionStateManager, SessionRuntimeService],
})
export class SessionsModule { }
