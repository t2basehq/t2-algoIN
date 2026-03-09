import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { DhanHQWebSocketService } from '../services/dhanhq-websocket.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { SessionEvents, SessionState } from './session.events.js';
import type { SlCalculatedEvent } from './session.events.js';
import { LifecycleEmitterService } from '../automation/websocket/lifecycle-emitter.service.js';

interface BreakoutSessionState {
    sessionId: string;
    symbolId: string;
    zoneGroupId: string;
    thresholdHigh: number;
    thresholdLow: number;
    hasTriggeredBreakout?: boolean;
}

@Injectable()
export class BreakoutEngineService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(BreakoutEngineService.name);

    // In-memory map of active sessions waiting for breakout
    // Map: securityId (string) -> BreakoutSessionState
    private activeSessions = new Map<string, BreakoutSessionState>();

    // Unsubscribe function for WebSocket data
    private unsubscribeWs: (() => void) | null = null;

    constructor(
        private readonly dhanWs: DhanHQWebSocketService,
        private readonly supabaseService: SupabaseService,
        private readonly eventEmitter: EventEmitter2,
        private readonly wsEmitter: LifecycleEmitterService
    ) { }

    onModuleInit() {
        this.logger.log('Initializing Real-Time Breakout Engine');
        this.unsubscribeWs = this.dhanWs.onMarketData(this.handleMarketData.bind(this));
    }

    onModuleDestroy() {
        if (this.unsubscribeWs) {
            this.unsubscribeWs();
        }
    }

    /**
     * Hook into SL_CALCULATED event: the session is now ready to wait for breakouts.
     * We calculate the thresholds and add it to our in-memory map.
     */
    @OnEvent(SessionEvents.SL_CALCULATED)
    async handleSessionArmedForBreakout(payload: SlCalculatedEvent) {
        const { sessionId, symbolId, zoneGroupId } = payload;
        this.logger.log(`[Breakout Engine] Armed for session ${sessionId}. Fetching zones to calculate thresholds...`);

        try {
            // 1. Fetch zones for this session to get High/Low
            const activeZones = await this.supabaseService.getZonesForSession(sessionId);
            if (!activeZones || activeZones.length < 2) {
                this.logger.error(`[Breakout Engine] Session ${sessionId} lacks complete zone pair. Cannot arm.`);
                return;
            }

            const highZone = activeZones.find(z => z.zone_type === 'HIGH');
            const lowZone = activeZones.find(z => z.zone_type === 'LOW');

            if (!highZone || !lowZone || highZone.high === null || lowZone.low === null) {
                this.logger.error(`[Breakout Engine] Session ${sessionId} zone data is incomplete.`);
                return;
            }

            // 2. Calculate thresholds (0.01% buffer)
            const thresholdHigh = highZone.high * 1.00015;
            const thresholdLow = lowZone.low * 0.99985;

            this.logger.log(`[Breakout Engine] Thresholds calculated for ${sessionId}: HIGH=${thresholdHigh.toFixed(2)}, LOW=${thresholdLow.toFixed(2)}`);

            // 3. Add to in-memory map
            // Note: We use DhanHQ securityId which is part of symbolId typically
            // Let's get the securityId from the symbol data directly to be safe
            const session = await this.supabaseService.getSymbolDataBySessionId(sessionId);
            if (!session) {
                this.logger.error(`[Breakout Engine] Could not load session data for ${sessionId}`);
                return;
            }

            if (!session.security_id) {
                this.logger.error(`[Breakout Engine] Cannot arm session ${sessionId}: security_id is null for symbol ${session.id}`);
                return;
            }

            this.activeSessions.set(session.security_id, {
                sessionId,
                symbolId: session.id,
                zoneGroupId,
                thresholdHigh,
                thresholdLow
            });

            this.logger.log(`[Breakout Engine] Successfully armed session ${sessionId} for symbol ${session.id}`);

            // 4. Connect WebSocket if not connected and forcibly subscribe to this symbol so ticks flow
            try {
                const userSession = await this.supabaseService.getServiceRoleClient()?.from('trading_sessions').select('user_id').eq('id', sessionId).single();
                if (userSession?.data?.user_id) {
                    await this.dhanWs.connect(userSession.data.user_id);
                    this.dhanWs.subscribe([{ ExchangeSegment: session.exchange_segment, SecurityId: Number(session.security_id) }]);
                    this.logger.log(`[Breakout Engine] Requested DhanHQ WebSocket subscription for ${session.exchange_segment}:${session.security_id}`);
                }
            } catch (wsError) {
                this.logger.warn(`[Breakout Engine] Could not establish dedicated WebSocket subscription:`, wsError);
            }

            // 5. Immediately check actual current price to ensure we didn't miss a breakout that just happened
            await this.checkCurrentPriceForImmediateBreakout(session.security_id, sessionId);

        } catch (error) {
            this.logger.error(`[Breakout Engine] Error arming session ${sessionId}:`, error);
        }
    }

    /**
     * Optional immediately checking price logic, against latest candles if live WS tick hasn't come yet
     */
    private async checkCurrentPriceForImmediateBreakout(securityId: string, sessionId: string) {
        // Implementation checking recent candles
        try {
            const sessionData = await this.supabaseService.getSymbolDataBySessionId(sessionId);
            if (!sessionData) return;

            const candles = await this.supabaseService.getLastNCandles(securityId, 1, '5', sessionData.started_at);
            if (candles && candles.length > 0) {
                const latestCandle = candles[candles.length - 1];
                this.logger.log(`[Breakout Engine] Checking immediate breakout against latest candle close: ${latestCandle.close}`);

                // Manually trigger a check pretending it's a live tick
                await this.evaluateBreakout(securityId, latestCandle.close);
            }
        } catch (e) {
            this.logger.warn(`Failed to check immediate price for ${sessionId}:`, e);
        }
    }

    private async handleMarketData(data: any) {
        // DhanHQ WS provides data.securityId
        if (!data || !data.securityId || data.lastTradedPrice === undefined) {
            return;
        }

        const securityIdStr = String(data.securityId);

        // We want to emit price to the frontend even if breakout has already triggered.
        // Find if any session (active or broken out) needs this tick.
        // To do this simply without DB lookups per tick, we can emit the tick to a generic symbol room, 
        //, but currently we emit to session room. The most efficient way is to keep a mapping of all active sessions 
        // (including post-breakout) that need ticks. For now we will rely on a new `tickSessions` map or just keep them in `activeSessions` but mark them triggered. 
        // Actually, deleting from `activeSessions` stops evaluation but also stops price emits.
        // Let's modify `evaluateBreakout` to not delete, or just add a flag `hasBrokenOut` to `BreakoutSessionState`.

        // Fast-path: check if we are monitoring this securityId
        if (!this.activeSessions.has(securityIdStr)) {
            return;
        }

        const sessionState = this.activeSessions.get(securityIdStr);
        if (sessionState) {
            // Emitting real-time price tick directly to the session room on the frontend UI
            this.wsEmitter.emitPriceUpdate(sessionState.sessionId, { price: data.lastTradedPrice });

            if (!sessionState.hasTriggeredBreakout) {
                await this.evaluateBreakout(securityIdStr, data.lastTradedPrice);
            }
        }
    }

    /**
     * Core logic to evaluate and trigger breakout
     */
    private async evaluateBreakout(securityIdStr: string, currentPrice: number) {
        const sessionState = this.activeSessions.get(securityIdStr);
        if (!sessionState) return;

        const { sessionId, zoneGroupId, thresholdHigh, thresholdLow } = sessionState;

        let breakoutDirection: 'BULLISH' | 'BEARISH' | null = null;

        // Log the tick evaluation as requested by the user
        this.logger.log(`[Breakout Engine] Tick being compared for session ${sessionId} - Tick Value: ${currentPrice} | High Threshold: ${thresholdHigh.toFixed(2)} | Low Threshold: ${thresholdLow.toFixed(2)}`);

        if (currentPrice >= thresholdHigh) {
            breakoutDirection = 'BULLISH';
            this.logger.log(`🚀 [Breakout Engine] BULLISH Breakout Detected for ${sessionId}! Price ${currentPrice} >= ${thresholdHigh}`);
        } else if (currentPrice <= thresholdLow) {
            breakoutDirection = 'BEARISH';
            this.logger.log(`🩸 [Breakout Engine] BEARISH Breakout Detected for ${sessionId}! Price ${currentPrice} <= ${thresholdLow}`);
        }

        if (breakoutDirection) {
            // Mark the session as triggered so it no longer evaluates breakout but keeps tracking ticks
            sessionState.hasTriggeredBreakout = true;

            // Execute state update atomically
            await this.executeBreakout(sessionState, breakoutDirection, currentPrice);
        }
    }

    private async executeBreakout(
        state: BreakoutSessionState,
        direction: 'BULLISH' | 'BEARISH',
        price: number
    ) {
        const { sessionId, symbolId, zoneGroupId } = state;

        try {
            const client = this.supabaseService.getServiceRoleClient();
            if (!client) throw new Error("Database client not available");

            // Verify idempotency
            const { data: dbSession, error } = await client.from('trading_sessions').select('state').eq('id', sessionId).single();
            if (error || !dbSession || dbSession.state !== SessionState.WAITING_BREAKOUT) {
                this.logger.warn(`[Breakout Engine] Session ${sessionId} is not in WAITING_BREAKOUT (current: ${dbSession?.state}). Ignoring breakout.`);
                return;
            }

            // Update State
            await client
                .from('trading_sessions')
                .update({ state: SessionState.BREAKOUT_DETECTED })
                .eq('id', sessionId);

            // Re-emit new live state to UI
            this.wsEmitter.emitSessionUpdate(sessionId, { state: SessionState.BREAKOUT_DETECTED });

            // Audit log
            await client.from('audit_logs').insert({
                trading_session_id: sessionId,
                zone_group_id: zoneGroupId,
                level: 'SUCCESS',
                event_type: SessionEvents.BREAKOUT_DETECTED,
                message: `Detected a breakout at ${price}`,
                context: {
                    price,
                    direction,
                    thresholdHigh: state.thresholdHigh,
                    thresholdLow: state.thresholdLow,
                    timestamp: new Date().toISOString()
                }
            });

            // We don't have a "candle" right now because it's real-time ticks.
            // We can emit a mocked up object or structure it accordingly for the system downstream.
            const breakoutPayload = {
                sessionId,
                symbolId,
                zoneGroupId,
                breakoutType: direction,
                breakoutCandle: { close: price, timestamp: new Date(), isLiveTick: true }
            };

            this.eventEmitter.emit(SessionEvents.BREAKOUT_DETECTED, breakoutPayload);

        } catch (error) {
            this.logger.error(`[Breakout Engine] Failed to process breakout for session ${sessionId}:`, error);
            // Re-add to monitoring since it failed?
            // Safer to let it be handled manually or by next system pass if DB failed, to avoid inf loops.
        }
    }
}
