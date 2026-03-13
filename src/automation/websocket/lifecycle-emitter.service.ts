import { Injectable, Logger } from '@nestjs/common';
import { AutomationLifecycleGateway } from './automation-lifecycle.gateway.js';
import { LifecycleEventDto } from './lifecycle-event.dto.js';

@Injectable()
export class LifecycleEmitterService {
    private readonly logger = new Logger(LifecycleEmitterService.name);

    constructor(private readonly gateway: AutomationLifecycleGateway) { }

    /**
     * Emits a lifecycle update event only to clients listening to specific symbol room
     */
    emitLifecycleEvent(symbol_id: string, payload: LifecycleEventDto) {
        const roomName = `symbol:${symbol_id}`;

        try {
            this.gateway.server.to(roomName).emit('lifecycle_update', payload);
            this.logger.debug(`Emitted lifecycle event [${payload.stage}] to room [${roomName}]`);
        } catch (error) {
            this.logger.error(`Failed to emit lifecycle event for ${symbol_id}: ${(error as Error).message}`);
        }
    }

    /**
     * Session Real-Time Updates (Room: session:sessionId)
     */
    private emitToSession(sessionId: string, eventName: string, payload: any) {
        const roomName = `session:${sessionId}`;
        try {
            this.gateway.server.to(roomName).emit(eventName, payload);
        } catch (error) {
            this.logger.error(`Failed to emit ${eventName} for session ${sessionId}: ${(error as Error).message}`);
        }
    }

    emitSessionUpdate(sessionId: string, payload: { state: string }) {
        this.emitToSession(sessionId, 'session_update', payload);
    }

    emitZoneUpdate(sessionId: string, payload: { high: number, low: number, width: number, trades: number }) {
        this.emitToSession(sessionId, 'zone_update', payload);
    }

    emitStrikeUpdate(sessionId: string, payload: { ce: number, pe: number }) {
        this.emitToSession(sessionId, 'strike_update', payload);
    }

    emitSlUpdate(sessionId: string, payload: { ce_sl: number, pe_sl: number }) {
        this.emitToSession(sessionId, 'sl_update', payload);
    }

    emitPriceUpdate(sessionId: string, payload: { price: number }) {
        this.emitToSession(sessionId, 'price_update', payload);
    }

    emitZoneTradeUpdate(sessionId: string, payload: { trades: number }) {
        this.emitToSession(sessionId, 'zone_trade_update', payload);
    }

    emitSessionRuntimeUpdate(sessionId: string, payload: any) {
        this.emitToSession(sessionId, 'SESSION_RUNTIME_UPDATE', payload);
    }
}
