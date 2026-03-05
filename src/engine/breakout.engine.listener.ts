import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { BreakoutService } from './breakout.service.js';
import { EngineEvents } from '../sessions/session.events.js';
import type { EngineBreakoutDetectedPayload } from '../sessions/session.events.js';
import { TradingLogger } from '../common/logger/trading.logger.js';

@Injectable()
export class BreakoutEngineListener {
    private readonly logger = new Logger(BreakoutEngineListener.name);

    constructor(private readonly breakoutService: BreakoutService) {}

    @OnEvent(EngineEvents.BREAKOUT_DETECTED)
    async handleBreakout(payload: EngineBreakoutDetectedPayload) {
        TradingLogger.logStepStart('BREAKOUT_EVENT_RECEIVED', { session_id: payload.strategy_instance_id, breakout_side: payload.breakout_side, spot_price: payload.spot_price });
        this.logger.log(`[Event: EngineEvents.BREAKOUT_DETECTED] Forwarding payload to BreakoutService`);
        try {
            await this.breakoutService.handleBreakout(payload);
            TradingLogger.logStepSuccess('BREAKOUT_EVENT_PROCESSED', { session_id: payload.strategy_instance_id });
        } catch (error: any) {
            TradingLogger.logStepError('BREAKOUT_EVENT_FAILED', error, { session_id: payload.strategy_instance_id });
            this.logger.error(`Failed to handle breakout via event listener: ${error.message}`);
        }
    }
}
