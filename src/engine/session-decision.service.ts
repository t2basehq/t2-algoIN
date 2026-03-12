import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SessionEvents, SessionState, EngineEvents } from '../sessions/session.events.js';
import type { TradeExitEvent } from '../sessions/session.events.js';
import { ZoneLifecycleService } from '../zones/zone-lifecycle.service.js';
import { SessionStateManager } from '../sessions/session-state.manager.js';
import { BreakoutLockManager } from './breakout-lock.manager.js';
import { NotificationService } from '../notifications/notification.service.js';

@Injectable()
export class SessionDecisionService {
    private readonly logger = new Logger(SessionDecisionService.name);

    constructor(
        private readonly zoneLifecycleService: ZoneLifecycleService,
        private readonly sessionStateManager: SessionStateManager,
        private readonly breakoutLockManager: BreakoutLockManager,
        private readonly eventEmitter: EventEmitter2,
        private readonly notificationService: NotificationService
    ) {}

    @OnEvent(SessionEvents.TRADE_EXIT)
    async handleTradeExit(payload: TradeExitEvent) {
        this.logger.log(`[SessionDecision] Processing TRADE_EXIT for Session ${payload.sessionId}. Reason: ${payload.reason}`);

        const { reason, sessionId, zoneGroupId, strategyInstanceId } = payload;

        // 1. Always unlock the zone first
        await this.breakoutLockManager.releaseLock(zoneGroupId);

        if (reason === 'TARGET') {
            this.logger.log(`[SessionDecision] TARGET HIT -> Searching for new zone.`);
            
            // Session State -> SEARCH_NEW_ZONE
            await this.sessionStateManager.transitionState(
                sessionId,
                SessionState.SEARCH_NEW_ZONE,
                'SESSION_SEARCH_NEW_ZONE',
                'INFO',
                'Target hit, triggering search for new zone.',
                { zoneGroupId, strategyInstanceId }
            );

            // Re-trigger the initial candle sync event to force the engine to find a valid new zone 
            // starting from current time
            this.eventEmitter.emit(SessionEvents.CANDLES_SYNCED, {
                sessionId,
                symbolId: null, // symbolId isn't explicitly passed in TRADE_EXIT payload, but the handler reads DB state. We pass if we have it.
            });

        } else if (reason === 'STOP_LOSS') {
            this.logger.log(`[SessionDecision] STOP_LOSS HIT -> Keeping zone ACTIVE and returning to WAITING_BREAKOUT.`);
            
            // Revert state to WAITING_BREAKOUT so the engine listens for the opposite breakout
            await this.sessionStateManager.transitionState(
                sessionId,
                SessionState.WAITING_BREAKOUT,
                'SESSION_WAITING_BREAKOUT',
                'WARN',
                'Stop loss hit. Awaiting reverse breakout.',
                { zoneGroupId, strategyInstanceId }
            );

            // Re-arm breakout engine to resume tick monitoring
            this.eventEmitter.emit(EngineEvents.REARM_BREAKOUT_ENGINE, {
                sessionId,
                zoneGroupId
            });
        } else if (reason === 'SESSION_CLOSED' || reason === 'TIME_EXIT') {
            // 🔴 Notification: SESSION_STOPPED — session has ended definitively
            try {
                this.notificationService.enqueueNotification({
                    event_type: 'SESSION_STOPPED',
                    level: 'INFO',
                    message: 'Trading session completed',
                    metadata: {
                        total_trades: 0,  // Summary stats are not available at this point;
                        wins: 0,          // for detailed stats, query the DB in a dedicated
                        losses: 0,        // SESSION_STOPPED handler if needed.
                        pnl: 0
                    }
                }).catch(() => {});
            } catch (notifyErr: any) {
                this.logger.warn(`[SessionDecision] SESSION_STOPPED notification failed: ${notifyErr.message}`);
            }
        }
    }
}
