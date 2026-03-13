import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { SupabaseService } from '../services/supabase.service.js';
import { ZoneCalculationService } from '../services/zone-calculation.service.js';
import { StrikeSelectionService } from '../strike-selection/strike-selection.service.js';
import { PremiumFetchService } from '../premium/premium-fetch.service.js';
import { SlCalculationService } from '../sl/sl-calculation.service.js';
import { ExecutionPrecomputeService } from '../execution/execution-precompute.service.js';
import { EngineGateway } from '../websocket/engine.gateway.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { LifecycleEmitterService } from '../automation/websocket/lifecycle-emitter.service.js';
import type {
    SessionStartedEvent,
    CandlesSyncedEvent,
    ZoneFoundEvent,
    StrikeSelectedEvent,
    PremiumFetchedEvent,
    SlCalculatedEvent,
    ExecutionPrecomputedEvent,
    SubscribeMarketDataEvent
} from './session.events.js';
import {
    SessionEvents,
    SessionState
} from './session.events.js';
import { TradingLogger } from '../common/logger/trading.logger.js';
import { NotificationService } from '../notifications/notification.service.js';
import { SessionRuntimeService } from './session-runtime.service.js';

@Injectable()
export class SessionEngineListener {
    private readonly logger = new Logger(SessionEngineListener.name);

    // In-memory lock to prevent race conditions from duplicate simultaneous events
    private readonly processingLocks = new Set<string>();

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly zoneCalculationService: ZoneCalculationService,
        private readonly strikeSelectionService: StrikeSelectionService,
        private readonly premiumFetchService: PremiumFetchService,
        private readonly slCalculationService: SlCalculationService,
        private readonly executionPrecomputeService: ExecutionPrecomputeService,
        private readonly engineGateway: EngineGateway,
        private readonly eventEmitter: EventEmitter2,
        private readonly wsEmitter: LifecycleEmitterService,
        private readonly notificationService: NotificationService,
        private readonly sessionRuntimeService: SessionRuntimeService
    ) { }

    /**
     * Helper to safely update session state and add audit log
     */
    private async updateStateAndLog(
        sessionId: string,
        newState: string,
        event: string,
        level: 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS',
        message: string,
        context: any,
        metadata?: { zoneGroupId?: string, optionContractId?: string }
    ) {
        const client = this.supabaseService.getServiceRoleClient();
        if (!client) {
            this.logger.error('Failed to get Supabase client for state update.');
            return false;
        }

        try {
            // Update State — also clear search_zone_started_at when a zone is successfully found
            // so the next cycle doesn't reuse the post-TP search timestamp.
            const stateUpdatePayload: Record<string, any> = { state: newState };
            if (newState === SessionState.ZONE_FOUND) {
                stateUpdatePayload.search_zone_started_at = null;
            }
            await client
                .from('trading_sessions')
                .update(stateUpdatePayload)
                .eq('id', sessionId);

            // Deduplication Check: Do not log if the *very last* log for this session is identically the same event
            if (event === 'ZONE_WAITING' || event === 'ENGINE_ERROR') {
                const { data: lastLog } = await client
                    .from('audit_logs')
                    .select('event_type')
                    .eq('trading_session_id', sessionId)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .single();

                if (lastLog && lastLog.event_type === event) {
                    this.logger.debug(`Skipped duplicate audit log for event ${event} on session ${sessionId}`);
                    return true;
                }
            }

            // Audit log
            const logEntry = {
                trading_session_id: sessionId,
                zone_group_id: metadata?.zoneGroupId || null,
                option_contract_id: metadata?.optionContractId || null,
                level,
                event_type: event,
                message,
                context
            };

            await TradingLogger.logLifecycle(
                client,
                sessionId,
                event,
                level,
                context,
                metadata
            );

            // WebSocket Broadcasts
            this.engineGateway.broadcastToSession(sessionId, 'lifecycle_update', {
                sessionId,
                state: newState,
                event,
                timestamp: new Date().toISOString()
            });

            this.engineGateway.broadcastToSession(sessionId, 'audit_log', logEntry);

            // Emit real-time state change to UI session room
            this.wsEmitter.emitSessionUpdate(sessionId, { state: newState });
            
            // Broadcast the full session runtime payload to the UI
            try {
                await this.sessionRuntimeService.broadcastRuntimeUpdate(sessionId, newState);
            } catch (err) {
                this.logger.error(`Failed to broadcast runtime update for session ${sessionId}:`, err);
            }

            return true;
        } catch (error) {
            this.logger.error(`Failed to update state to ${newState} for session ${sessionId}:`, error);
            return false;
        }
    }

    /**
     * Helper for Idempotency: Verify the session is in the expected prior state
     */
    private async verifyState(sessionId: string, expectedState: string): Promise<boolean> {
        const client = this.supabaseService.getServiceRoleClient();
        if (!client) return false;

        const { data, error } = await client
            .from('trading_sessions')
            .select('state')
            .eq('id', sessionId)
            .single();

        if (error || !data) {
            this.logger.warn(`Failed to verify state for session ${sessionId}.`);
            return false;
        }

        if (data.state !== expectedState) {
            this.logger.warn(`Idempotency guard: Session ${sessionId} is in state ${data.state}, expected ${expectedState}. Skipping event.`);
            return false;
        }

        return true;
    }

    // ==========================================
    // STEP 1: INITIAL ORCHESTRATION EVENT
    // ==========================================
    @OnEvent(SessionEvents.SESSION_STARTED)
    async handleSessionStarted(payload: SessionStartedEvent) {
        const { sessionId, symbolId } = payload;
        this.logger.log(`[Engine] Processing SESSION_STARTED for Session ${sessionId}`);

        // State Guard
        if (!(await this.verifyState(sessionId, SessionState.INITIAL))) return;

        // Session successfully initialized. Waiting for background sync worker to download historical
        // or current candles. The Sync Worker natively emits CANDLES_SYNCED which continues the pipeline.
        // NOTE: SESSION_STARTED notification is sent by sessions.service.ts at session creation time.
        this.logger.log(`[Engine] Session ${sessionId} initialized. Awaiting candle sync to evaluate zones.`);
    }

    // ==========================================
    // STEP 2: CANDLES_SYNCED -> ZONE_FOUND
    // ==========================================
    @OnEvent(SessionEvents.CANDLES_SYNCED)
    async handleCandlesSynced(payload: CandlesSyncedEvent) {
        const { sessionId, symbolId } = payload;

        // Dedup lock: Prevent overlapping identical events from duplicating operations
        if (this.processingLocks.has(sessionId)) {
            this.logger.debug(`[Engine] Session ${sessionId} is already actively processing a CANDLES_SYNCED event. Ignoring duplicate.`);
            return;
        }

        this.processingLocks.add(sessionId);

        try {
            this.logger.log(`[Engine] Processing CANDLES_SYNCED for Session ${sessionId}`);

            // State Branching
            const client = this.supabaseService.getServiceRoleClient();
            if (!client) throw new Error("Database client not available");

            const { data, error } = await client.from('trading_sessions').select('state').eq('id', sessionId).single();
            if (error || !data) throw new Error(`Failed to fetch session state for ${sessionId}`);

            const state = data.state;

            const allowedStates = [SessionState.INITIAL, 'SEARCH_NEW_ZONE'];

            if (allowedStates.includes(state as any)) {
                this.logger.log(
                    `[Engine] Starting zone calculation for session ${sessionId} from state ${state}`
                );

                // ATOMIC DISTRIBUTED LOCK: Claim exclusive rights to calculate zones by moving state to ZONE_CALCULATING.
                // This completely prevents multiple backend instances from calculating and duplicating zones simultaneously.
                // NOTE: We intentionally do NOT update search_zone_started_at here — ZoneCalculationService reads it
                // after this point and uses it to determine the correct candle fetch start time post-TP.
                this.logger.log(`[Engine] Claiming ZONE_CALCULATING for session ${sessionId}. Prior state: ${state}. search_zone_started_at will be preserved for ZoneCalculationService.`);
                const { data: claimData, error: claimError } = await client
                    .from('trading_sessions')
                    .update({ state: 'ZONE_CALCULATING' })
                    .eq('id', sessionId)
                    .eq('state', state)
                    .select('id');

                if (claimError || !claimData || claimData.length === 0) {
                    this.logger.debug(`[Engine] Session ${sessionId} already claimed by another process or state changed. Ignoring concurrent CANDLES_SYNCED.`);
                    return; // Another process won the race. Silently exit and let the winner handle the rest.
                }

                // Business Logic: Run zone detection (We now have exclusive rights)
                const result = await this.zoneCalculationService.calculateAndStoreZone(sessionId);

                // Verify a zone was actually found and saved
                if (result && result.zones && result.zones.length > 0) {
                    const zoneGroupId = result.zones[0].zone_group_id;

                    const highZone = result.zones.find((z: any) => z.zone_type === 'HIGH');
                    const lowZone = result.zones.find((z: any) => z.zone_type === 'LOW');
                    const zoneHighText = highZone && highZone.high !== null ? highZone.high.toFixed(2) : 'N/A';
                    const zoneLowText = lowZone && lowZone.low !== null ? lowZone.low.toFixed(2) : 'N/A';

                    // Emit real-time Zone payload
                    if (highZone && lowZone && highZone.high !== null && lowZone.low !== null) {
                        this.wsEmitter.emitZoneUpdate(sessionId, {
                            high: highZone.high,
                            low: lowZone.low,
                            width: Math.abs(highZone.high - lowZone.low),
                            trades: 0
                        });
                    }

                    await this.updateStateAndLog(
                        sessionId,
                        SessionState.ZONE_FOUND,
                        SessionEvents.ZONE_FOUND,
                        'SUCCESS',
                        `Zones detected at High: ${zoneHighText} and Low : ${zoneLowText}.`,
                        { timestamp: new Date(), count: result.zones.length },
                        { zoneGroupId }
                    );

                    this.eventEmitter.emit(SessionEvents.ZONE_FOUND, {
                        sessionId,
                        symbolId,
                        zoneGroupId
                    } as ZoneFoundEvent);
                } else {
                    // If no zone found, we remain in the current allowed state. Do not upgrade state!
                    // We keep state so that the next 5-minute cron will re-scan safely.
                    await this.updateStateAndLog(
                        sessionId,
                        state,
                        'ZONE_WAITING',
                        'WARN',
                        'Waiting for the zones to be formed.',
                        { timestamp: new Date() }
                    );
                }
            } else if (state === SessionState.WAITING_BREAKOUT) {
                // Breakout checking is now handled by the real-time BreakoutEngineService
                this.logger.debug(`[Engine] Session ${sessionId} is in WAITING_BREAKOUT. Waiting for real-time tick breakout detection.`);
            } else {
                this.logger.debug(`[Engine] Session ${sessionId} ignores CANDLES_SYNCED in state: ${state}`);
            }
        } catch (error: any) {
            this.logger.error(`[Engine] Error calculating zones for session ${sessionId} on sync:`, error);
            await this.updateStateAndLog(sessionId, SessionState.FAILED, 'ENGINE_ERROR', 'ERROR', error.message, { stack: error.stack });

            // 🚨 Notification: CRITICAL_ERROR
            this.notificationService.enqueueNotification({
                event_type: 'CRITICAL_ERROR',
                level: 'ERROR',
                metadata: { stage: 'ZONE_CALCULATION', message: error.message }
            }).catch(() => {});
        } finally {
            // Always release the lock
            this.processingLocks.delete(sessionId);
        }
    }

    // ==========================================
    // STEP 2: ZONE_FOUND -> STRIKE_SELECTED
    // ==========================================
    @OnEvent(SessionEvents.ZONE_FOUND)
    async handleZoneFound(payload: ZoneFoundEvent) {
        const { sessionId, symbolId, zoneGroupId } = payload;
        this.logger.log(`[Engine] Processing ZONE_FOUND for Session ${sessionId}`);

        // State Guard
        if (!(await this.verifyState(sessionId, SessionState.ZONE_FOUND))) return;

        try {
            // Business Logic
            const result = await this.strikeSelectionService.prepareStrikesForZones(sessionId, zoneGroupId);

            await this.updateStateAndLog(
                sessionId,
                SessionState.STRIKE_SELECTED,
                SessionEvents.STRIKE_SELECTED,
                'SUCCESS',
                `ATM strike price fetched for the two zones.`,
                result,
                { zoneGroupId }
            );

            if (result && result.high_side && result.low_side) {
                // High side is associated with CE (bullish breakout), Low side is associated with PE (bearish breakdown)
                this.wsEmitter.emitStrikeUpdate(sessionId, {
                    ce: result.high_side.option_type === 'CE' ? result.high_side.strike : result.low_side.strike,
                    pe: result.low_side.option_type === 'PE' ? result.low_side.strike : result.high_side.strike
                });
            }

            // Note: The prepareStrikesForZones method doesn't inherently return the contract DB IDs,
            // but we can query them or adjust the return payload. It's better to verify the structure.
            // Let's assume the DB returned the ids in a nested way recently or we just rely on premium fetcher
            // doing an independent query natively (which it does via zoneGroupId).
            this.eventEmitter.emit(SessionEvents.STRIKE_SELECTED, {
                sessionId,
                symbolId,
                zoneGroupId,
                ceOptionId: 'deferred_to_fetcher',
                peOptionId: 'deferred_to_fetcher'
            } as StrikeSelectedEvent);

        } catch (error: any) {
            this.logger.error(`[Engine] Error selecting strikes for session ${sessionId}:`, error);
            await this.updateStateAndLog(sessionId, SessionState.FAILED, 'ENGINE_ERROR', 'ERROR', error.message, { stack: error.stack, zoneGroupId });

            // 🚨 Notification: CRITICAL_ERROR
            this.notificationService.enqueueNotification({
                event_type: 'CRITICAL_ERROR',
                level: 'ERROR',
                metadata: { stage: 'STRIKE_SELECTION', message: error.message }
            }).catch(() => {});
        }
    }

    // ==========================================
    // STEP 3: STRIKE_SELECTED -> PREMIUM_FETCHED
    // ==========================================
    @OnEvent(SessionEvents.STRIKE_SELECTED)
    async handleStrikeSelected(payload: StrikeSelectedEvent) {
        const { sessionId, symbolId, zoneGroupId, ceOptionId, peOptionId } = payload;
        this.logger.log(`[Engine] Processing STRIKE_SELECTED for Session ${sessionId}`);

        // State Guard
        if (!(await this.verifyState(sessionId, SessionState.STRIKE_SELECTED))) return;

        try {
            // Business Logic
            // The PremiumFetchService natively validates the candle count and inserts its own audit logs natively, but we orchestrate the state.
            const result = await this.premiumFetchService.fetchPremiumForZoneGroup(zoneGroupId);

            // Validation (Premium Fetcher throws on critical failure, so we rely on try/catch)
            // Premium fetcher actually catches internal Dhan API errors and just logs warnings if it didn't get exactly 2.
            // If it succeeded to some degree:
            if (result.ceCandlesSaved === 2 && result.peCandlesSaved === 2) {
                await this.updateStateAndLog(
                    sessionId,
                    SessionState.PREMIUM_FETCHED,
                    SessionEvents.PREMIUM_FETCHED,
                    'SUCCESS',
                    `Premium price for the two strikes are fetched.`,
                    result,
                    { zoneGroupId }
                );

                this.eventEmitter.emit(SessionEvents.PREMIUM_FETCHED, {
                    sessionId,
                    symbolId,
                    zoneGroupId,
                    ceOptionId,
                    peOptionId
                } as PremiumFetchedEvent);
            } else {
                throw new Error(`Incomplete premium fetch. CE Candles: ${result.ceCandlesSaved}, PE Candles: ${result.peCandlesSaved}`);
            }

        } catch (error: any) {
            this.logger.error(`[Engine] Error fetching premium for session ${sessionId}:`, error);
            await this.updateStateAndLog(sessionId, SessionState.FAILED, 'ENGINE_ERROR', 'ERROR', error.message, { stack: error.stack, zoneGroupId });

            // 🚨 Notification: CRITICAL_ERROR
            this.notificationService.enqueueNotification({
                event_type: 'CRITICAL_ERROR',
                level: 'ERROR',
                metadata: { stage: 'PREMIUM_FETCH', message: error.message }
            }).catch(() => {});
        }
    }

    // ==========================================
    // STEP 4: PREMIUM_FETCHED -> SL_CALCULATED
    // ==========================================
    @OnEvent(SessionEvents.PREMIUM_FETCHED)
    async handlePremiumFetched(payload: PremiumFetchedEvent) {
        const { sessionId, symbolId, zoneGroupId } = payload;
        this.logger.log(`[Engine] Processing PREMIUM_FETCHED for Session ${sessionId}`);

        // State Guard
        if (!(await this.verifyState(sessionId, SessionState.PREMIUM_FETCHED))) return;

        try {
            // Business Logic
            const result = await this.slCalculationService.computeSLForZone(zoneGroupId);

            await this.updateStateAndLog(
                sessionId,
                SessionState.SL_CALCULATED,
                SessionEvents.SL_CALCULATED,
                'SUCCESS',
                `Stop-loss calculated for the two premium prices.`,
                result,
                { zoneGroupId }
            );

            // Fetch the SL prices, strikes, and zone levels for WS emit + ZONE_READY notification
            const client = this.supabaseService.getServiceRoleClient();
            if (client) {
                const { data: optionData } = await client.from('strike_selections').select('option_contract_id, option_type, atm_price, breakout_side').eq('zone_group_id', zoneGroupId);
                if (optionData) {
                    const ceSelection = optionData.find(o => o.option_type === 'CE');
                    const peSelection = optionData.find(o => o.option_type === 'PE');
                    const ceId = ceSelection?.option_contract_id;
                    const peId = peSelection?.option_contract_id;

                    const { data: slData } = await client.from('zone_sl_levels').select('option_contract_id, sl_price').in('option_contract_id', [ceId, peId].filter(Boolean));
                    if (slData && ceId && peId) {
                        const ceSl = slData.find(s => s.option_contract_id === ceId)?.sl_price;
                        const peSl = slData.find(s => s.option_contract_id === peId)?.sl_price;
                        if (ceSl && peSl) {
                            this.wsEmitter.emitSlUpdate(sessionId, { ce_sl: ceSl, pe_sl: peSl });
                        }

                        // 📊 Notification: ZONE_READY — fired after SL calculated (engine is fully prepped)
                        try {
                            const { data: sessionData } = await client
                                .from('trading_sessions')
                                .select('user_id, symbol_id')
                                .eq('id', sessionId)
                                .single();

                            const { data: zones } = await client
                                .from('zones')
                                .select('zone_type, high, low')
                                .eq('zone_group_id', zoneGroupId);

                            const highZone = zones?.find(z => z.zone_type === 'HIGH');
                            const lowZone = zones?.find(z => z.zone_type === 'LOW');

                            if (sessionData) {
                                const { data: symbolData } = await client
                                    .from('symbols')
                                    .select('symbol')
                                    .eq('id', sessionData.symbol_id || symbolId)
                                    .single();

                                await this.notificationService.enqueueNotification({
                                    event_type: 'ZONE_READY',
                                    level: 'SUCCESS',
                                    message: 'Zone ready — engine waiting for breakout',
                                    userId: sessionData.user_id,
                                    metadata: {
                                        symbol: symbolData?.symbol || symbolId,
                                        zone_high: highZone?.high ?? 'N/A',
                                        zone_low: lowZone?.low ?? 'N/A',
                                        ce_strike: ceSelection?.atm_price ?? 'N/A',
                                        pe_strike: peSelection?.atm_price ?? 'N/A',
                                        ce_sl: ceSl,
                                        pe_sl: peSl
                                    }
                                });
                            }
                        } catch (notifyErr: any) {
                            this.logger.warn(`[Engine] ZONE_READY notification failed: ${notifyErr.message}`);
                        }
                    }
                }
            }

            this.eventEmitter.emit(SessionEvents.SL_CALCULATED, {
                sessionId,
                symbolId,
                zoneGroupId
            } as SlCalculatedEvent);

        } catch (error: any) {
            this.logger.error(`[Engine] Error calculating SL for session ${sessionId}:`, error);
            await this.updateStateAndLog(sessionId, SessionState.FAILED, 'ENGINE_ERROR', 'ERROR', error.message, { stack: error.stack, zoneGroupId });

            // 🚨 Notification: CRITICAL_ERROR
            this.notificationService.enqueueNotification({
                event_type: 'CRITICAL_ERROR',
                level: 'ERROR',
                metadata: { stage: 'SL_CALCULATION', message: error.message }
            }).catch(() => {});
        }
    }

    // ==========================================
    // STEP 5: SL_CALCULATED -> EXECUTION_PRECOMPUTED
    // ==========================================
    @OnEvent(SessionEvents.SL_CALCULATED)
    async handleSlCalculated(payload: SlCalculatedEvent) {
        const { sessionId, symbolId, zoneGroupId } = payload;
        this.logger.log(`[Engine] Processing SL_CALCULATED for Session ${sessionId}`);

        // State Guard
        if (!(await this.verifyState(sessionId, SessionState.SL_CALCULATED))) return;

        try {
            await this.executionPrecomputeService.prepareExecutionPlan(zoneGroupId, sessionId);

            await this.updateStateAndLog(
                sessionId,
                SessionState.EXECUTION_PRECOMPUTED,
                SessionEvents.EXECUTION_PRECOMPUTED,
                'SUCCESS',
                `Execution plan successfully cached in Redis for zone group.`,
                { timestamp: new Date() },
                { zoneGroupId }
            );

            this.eventEmitter.emit(SessionEvents.EXECUTION_PRECOMPUTED, {
                sessionId,
                symbolId,
                zoneGroupId
            } as ExecutionPrecomputedEvent);

        } catch (error: any) {
            this.logger.error(`[Engine] Error precomputing execution plan for session ${sessionId}:`, error);
            await this.updateStateAndLog(sessionId, SessionState.FAILED, 'ENGINE_ERROR', 'ERROR', error.message, { stack: error.stack, zoneGroupId });

            // 🚨 Notification: CRITICAL_ERROR
            this.notificationService.enqueueNotification({
                event_type: 'CRITICAL_ERROR',
                level: 'ERROR',
                metadata: { stage: 'EXECUTION_PRECOMPUTE', message: error.message }
            }).catch(() => {});
        }
    }

    // ==========================================
    // STEP 6: EXECUTION_PRECOMPUTED -> WAITING_BREAKOUT
    // ==========================================
    @OnEvent(SessionEvents.EXECUTION_PRECOMPUTED)
    async handleExecutionPrecomputed(payload: ExecutionPrecomputedEvent) {
        const { sessionId, zoneGroupId } = payload;
        this.logger.log(`[Engine] Processing EXECUTION_PRECOMPUTED for Session ${sessionId}`);

        // State Guard
        if (!(await this.verifyState(sessionId, SessionState.EXECUTION_PRECOMPUTED))) return;

        try {
            // Emitting SUBSCRIBE_MARKET_DATA instead of direct transition to ENGINE_READY.
            // Wait for Market Data Listener to do this when ready.
            const sessionDataResult = await this.supabaseService.getServiceRoleClient()!
                .from('trading_sessions')
                .select('strategy_instance_id')
                .eq('id', sessionId)
                .single();

            const strategyInstanceId = sessionDataResult.data?.strategy_instance_id;

            if (strategyInstanceId) {
                // Ensure strategy instance goes to RUNNING mode natively here
                await this.supabaseService.getServiceRoleClient()!
                    .from('strategy_instances')
                    .update({ state: 'RUNNING' })
                    .eq('id', strategyInstanceId);
                this.logger.log(`[Engine] Strategy Instance ${strategyInstanceId} state updated to RUNNING`);
            }

            this.eventEmitter.emit(SessionEvents.SUBSCRIBE_MARKET_DATA, {
                session_id: sessionId,
                strategy_instance_id: strategyInstanceId || 'unknown',
                zone_group_id: zoneGroupId
            } as SubscribeMarketDataEvent);

            // The transition to WAITING_BREAKOUT and ENGINE_READY audit logs is moved to market-data.listener.ts
            this.logger.log(`[Engine] Triggered Market Data Subscription for Session ${sessionId}`);

        } catch (error: any) {
            this.logger.error(`[Engine] Error finalizing state for session ${sessionId}:`, error);
            await this.updateStateAndLog(sessionId, SessionState.FAILED, 'ENGINE_ERROR', 'ERROR', error.message, { stack: error.stack, zoneGroupId });

            // 🚨 Notification: CRITICAL_ERROR
            this.notificationService.enqueueNotification({
                event_type: 'CRITICAL_ERROR',
                level: 'ERROR',
                metadata: { stage: 'ENGINE_READY', message: error.message }
            }).catch(() => {});
        }
    }
}
