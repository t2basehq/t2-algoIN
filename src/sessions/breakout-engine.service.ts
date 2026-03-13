import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { DhanHQWebSocketService } from '../services/dhanhq-websocket.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { SessionEvents, SessionState, EngineEvents } from './session.events.js';
import type { ExecutionPrecomputedEvent } from './session.events.js';
import { LifecycleEmitterService } from '../automation/websocket/lifecycle-emitter.service.js';
import { NotificationService } from '../notifications/notification.service.js';

interface BreakoutSessionState {
    sessionId: string;
    symbolId: string;
    zoneGroupId: string;
    strategyInstanceId: string;
    thresholdHigh: number | null;
    thresholdLow: number | null;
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
        private readonly wsEmitter: LifecycleEmitterService,
        private readonly notificationService: NotificationService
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
     * Hook into EXECUTION_PRECOMPUTED (ENGINE_READY) event: the session is now ready to wait for breakouts.
     * We calculate the thresholds and add it to our in-memory map.
     */
    @OnEvent(SessionEvents.EXECUTION_PRECOMPUTED)
    async handleSessionArmedForBreakout(payload: ExecutionPrecomputedEvent) {
        this.logger.log(`[Breakout Engine] Armed for session ${payload.sessionId}. Fetching zones to calculate thresholds...`);
        await this.armSession(payload.sessionId, payload.zoneGroupId);
    }

    @OnEvent(EngineEvents.REARM_BREAKOUT_ENGINE)
    async handleRearm(payload: { sessionId: string; zoneGroupId: string }) {
        this.logger.log(`[BreakoutEngine] Re-arming breakout monitoring for session ${payload.sessionId}`);
        await this.armSession(payload.sessionId, payload.zoneGroupId);
        this.logger.log(`[BreakoutEngine] Tick monitoring resumed for session ${payload.sessionId}`);
    }

    /**
     * Reusable method to calculate thresholds and register session in memory map
     */
    public async armSession(sessionId: string, zoneGroupId: string) {
        try {
            // 1. Fetch active zones for this session (already filtered by is_active=true)
            const activeZones = await this.supabaseService.getZonesForSession(sessionId);
            if (!activeZones || activeZones.length === 0) {
                this.logger.warn(`[Breakout Engine] Session ${sessionId} has no active zones. Cannot arm.`);
                return;
            }

            const highZone = activeZones.find(z => z.zone_type === 'HIGH');
            const lowZone = activeZones.find(z => z.zone_type === 'LOW');

            // At least one zone must have valid data
            const hasHigh = highZone && highZone.high !== null;
            const hasLow = lowZone && lowZone.low !== null;

            if (!hasHigh && !hasLow) {
                this.logger.error(`[Breakout Engine] Session ${sessionId} zone data is incomplete — no valid HIGH or LOW zone found.`);
                return;
            }

            // 2. Calculate thresholds (0.01% buffer) — only for existing zones
            const thresholdHigh = hasHigh ? highZone!.high * 1.00015 : null;
            const thresholdLow = hasLow ? lowZone!.low * 0.99985 : null;

            this.logger.debug(`[Breakout Engine] Active zones for ${sessionId}: ${activeZones.map(z => z.zone_type).join(', ')}`);
            this.logger.log(`[Breakout Engine] Thresholds calculated for ${sessionId}: HIGH=${thresholdHigh?.toFixed(2) ?? 'N/A'}, LOW=${thresholdLow?.toFixed(2) ?? 'N/A'}`);

            // 3. Get securityId from the symbol data
            const session = await this.supabaseService.getSymbolDataBySessionId(sessionId);
            if (!session) {
                this.logger.error(`[Breakout Engine] Could not load session data for ${sessionId}`);
                return;
            }

            if (!session.security_id) {
                this.logger.error(`[Breakout Engine] Cannot arm session ${sessionId}: security_id is null for symbol ${session.id}`);
                return;
            }

            // Fetch strategy instance ID and user ID
            const userSession = await this.supabaseService.getServiceRoleClient()?.from('trading_sessions').select('user_id, strategy_instance_id').eq('id', sessionId).single();
            const strategyInstanceId = userSession?.data?.strategy_instance_id || 'unknown';

            this.activeSessions.set(session.security_id, {
                sessionId,
                symbolId: session.id,
                zoneGroupId,
                strategyInstanceId,
                thresholdHigh,
                thresholdLow
            });

            this.logger.log(`[Engine] Tick monitoring activated for session ${sessionId}`);
            if (thresholdHigh !== null) this.logger.log(`[Engine] Watching HIGH breakout: ${thresholdHigh.toFixed(2)}`);
            if (thresholdLow !== null) this.logger.log(`[Engine] Watching LOW breakout: ${thresholdLow.toFixed(2)}`);

            // 4. No need to connect WebSocket here because MarketDataListener 
            // exclusively handles instrument subscriptions into the central singleton TickStreamService.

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

        // Log the tick evaluation — only show thresholds that are armed
        this.logger.log(`[Breakout Engine] Tick being compared for session ${sessionId} - Tick Value: ${currentPrice} | High Threshold: ${thresholdHigh?.toFixed(2) ?? 'N/A (disabled)'} | Low Threshold: ${thresholdLow?.toFixed(2) ?? 'N/A (disabled)'}`);

        if (thresholdHigh !== null && currentPrice >= thresholdHigh) {
            breakoutDirection = 'BULLISH';
            this.logger.log(`[Engine] Breakout detected (BULLISH) for ${sessionId}! Price ${currentPrice} >= ${thresholdHigh}`);
        } else if (thresholdLow !== null && currentPrice <= thresholdLow) {
            breakoutDirection = 'BEARISH';
            this.logger.log(`[Engine] Breakout detected (BEARISH) for ${sessionId}! Price ${currentPrice} <= ${thresholdLow}`);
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
            
            // Try to notify via Telegram/UI
            try {
                const userSession = await client.from('trading_sessions').select('user_id').eq('id', sessionId).single();
                if (userSession?.data?.user_id) {
                    const symbolData = await client.from('symbols').select('symbol').eq('id', symbolId).single();
                    const friendlySymbol = symbolData?.data?.symbol || symbolId;

                    this.notificationService.notify({
                        userId: userSession.data.user_id,
                        type: 'BREAKOUT_DETECTED',
                        channels: ['UI'],
                        data: {
                            symbol: friendlySymbol,
                            side: direction,
                            price
                        }
                    }).catch(() => {});
                }
            } catch (notifyErr) {
                this.logger.warn(`Failed to send BREAKOUT notification for session ${sessionId}`);
            }

            // Use the isolated Execution Engine Event
            // Required by BreakoutService via EngineBreakoutDetectedPayload
            const executionPayload = {
                strategy_instance_id: state.strategyInstanceId,
                zone_group_id: zoneGroupId,
                breakout_side: direction === 'BULLISH' ? 'HIGH' : 'LOW' as 'HIGH' | 'LOW',
                spot_price: price,
                timestamp: new Date().toISOString()
            };

            this.eventEmitter.emit(EngineEvents.BREAKOUT_DETECTED, executionPayload);

            // Emit the native session payload for UI logic and standard analytics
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
