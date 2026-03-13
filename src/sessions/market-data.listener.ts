import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SessionEvents, SessionState } from './session.events.js';
import type { SubscribeMarketDataEvent } from './session.events.js';
import { RedisService } from '../redis/redis.service.js';
import { TickStreamService } from '../services/tick-stream.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';
import { InstrumentDto } from '../common/dto/dhanhq.dto.js';
import { SupabaseService } from '../services/supabase.service.js';

import { LifecycleEmitterService } from '../automation/websocket/lifecycle-emitter.service.js';
import { SessionRuntimeService } from './session-runtime.service.js';
import { EngineGateway } from '../websocket/engine.gateway.js';

@Injectable()
export class MarketDataListener {
    private readonly logger = new Logger(MarketDataListener.name);

    constructor(
        private readonly redisService: RedisService,
        private readonly tickStreamService: TickStreamService,
        private readonly eventEmitter: EventEmitter2,
        private readonly supabaseService: SupabaseService,
        private readonly wsEmitter: LifecycleEmitterService,
        private readonly sessionRuntimeService: SessionRuntimeService,
        private readonly engineGateway: EngineGateway,
    ) {}

    @OnEvent(SessionEvents.SUBSCRIBE_MARKET_DATA)
    async handleSubscribeMarketData(payload: SubscribeMarketDataEvent) {
        const { session_id, strategy_instance_id, zone_group_id } = payload;
        this.logger.log(`[MarketDataListener] Processing SUBSCRIBE_MARKET_DATA for Session ${session_id}`);

        try {
            const client = this.supabaseService.getServiceRoleClient();
            if (!client) throw new Error("Database client not available");

            // 1. Fetch User ID to establish websocket context
            const { data: sessionData } = await client
                .from('trading_sessions')
                .select('user_id')
                .eq('id', session_id)
                .single();
            
            const userId = sessionData?.user_id;
            if (!userId) {
                throw new Error(`Failed to resolve user_id for session ${session_id}`);
            }

            // 2. Fetch execution plan from Redis
            const planKey = `execution_plan:${zone_group_id}`;
            const executionPlanRaw = await this.redisService.get(planKey);

            if (!executionPlanRaw) {
                throw new Error(`Execution plan missing for zone_group_id: ${zone_group_id}`);
            }

            // 3. Extract required instruments (Spot/Index + Options)
            const instrumentsToSubscribe: InstrumentDto[] = [];

            // Helper to collect ExchangeSegment and SecurityId safely
            const addInstrument = (exchangeSegment: string, securityIdStr: string) => {
                if (exchangeSegment && securityIdStr) {
                    instrumentsToSubscribe.push({
                        ExchangeSegment: exchangeSegment,
                        SecurityId: Number(securityIdStr)
                    });
                }
            };

            // Assuming spot comes from symbol level data which we might need to fetch separately if not in plan
            const highPlan = executionPlanRaw.high_breakout;
            const lowPlan = executionPlanRaw.low_breakout;

            // Log details to ensure what plan contains
            this.logger.debug(`[MarketDataListener] High Plan Security ID: ${highPlan?.security_id}`);
            this.logger.debug(`[MarketDataListener] Low Plan Security ID: ${lowPlan?.security_id}`);

            if (highPlan?.security_id) {
                this.logger.log(`[MarketDataListener] Subscribed HIGH option security_id=${highPlan.security_id}`);
                addInstrument(highPlan.exchange_segment || 'NSE_FNO', String(highPlan.security_id));
            }
            if (lowPlan?.security_id) {
                this.logger.log(`[MarketDataListener] Subscribed LOW option security_id=${lowPlan.security_id}`);
                addInstrument(lowPlan.exchange_segment || 'NSE_FNO', String(lowPlan.security_id));
            }

            // Spot Symbol Setup:
            const { data: symbolData } = await client
                .from('symbol_data')
                .select('exchange_segment, security_id')
                .eq('trading_session_id', session_id)
                .single();
            
            if (symbolData) {
                addInstrument(symbolData.exchange_segment, symbolData.security_id);
            }

            // 4. Send subscription request to TickStreamService
            if (instrumentsToSubscribe.length > 0) {
                this.logger.log(`[MarketDataListener] Initiating WebSocket connection and subscribing ${instrumentsToSubscribe.length} instruments...`);
                await this.tickStreamService.subscribe(instrumentsToSubscribe, userId);

                await TradingLogger.logLifecycle(
                    client,
                    session_id,
                    'MARKET_DATA_SUBSCRIBED',
                    'SUCCESS',
                    `Successfully connected global WebSocket and subscribed to ${instrumentsToSubscribe.length} instruments.`,
                    { zoneGroupId: zone_group_id }
                );
            } else {
                this.logger.warn(`No valid instruments found to subscribe for session ${session_id}. Proceeding to engine anyway (memory tick evaluation).`);
            }

            // 5. Update session state to WAITING_BREAKOUT
            // This event triggers BreakoutEngineService which activates breakout zone monitoring
            await client
                .from('trading_sessions')
                .update({ state: SessionState.WAITING_BREAKOUT })
                .eq('id', session_id);

            // Real-time broadcasts to ensure UI updates immediately
            this.wsEmitter.emitSessionUpdate(session_id, { state: SessionState.WAITING_BREAKOUT });
            this.engineGateway.broadcastToSession(session_id, 'session_lifecycle_update', {
                lifecycle_state: SessionState.WAITING_BREAKOUT,
                timestamp: new Date().toISOString()
            });
            await this.sessionRuntimeService.broadcastRuntimeUpdate(session_id, SessionState.WAITING_BREAKOUT);

            await TradingLogger.logLifecycle(
                client,
                session_id,
                'ENGINE_READY',
                'INFO',
                `Session is fully armed and waiting for breakout.`,
                { zoneGroupId: zone_group_id }
            );

        } catch (error: any) {
            this.logger.error(`Error in MarketDataListener for session ${session_id}:`, error);
            const client = this.supabaseService.getServiceRoleClient();
            if (client) {
                await TradingLogger.logLifecycle(client, session_id, 'ENGINE_ERROR', 'ERROR', error.message, { zoneGroupId: zone_group_id });
            }
        }
    }
}
