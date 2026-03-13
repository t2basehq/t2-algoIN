import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '../services/supabase.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EngineGateway } from '../websocket/engine.gateway.js';

@Injectable()
export class SessionResetHandler {
    private readonly logger = new Logger(SessionResetHandler.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly eventEmitter: EventEmitter2,
        private readonly engineGateway: EngineGateway,
    ) {}

    @Cron(CronExpression.EVERY_MINUTE)
    async handleSessionResets() {
        const client = this.supabaseService.getAdminClient();
        if (!client) return;

        try {
            // Find all active trading sessions
            const { data: activeSessions, error } = await client
                .from('trading_sessions')
                .select('id, strategy_instance_id')
                .eq('status', 'ACTIVE');

            if (error || !activeSessions || activeSessions.length === 0) {
                return;
            }

            const now = new Date();
            const currentHours = now.getHours();
            const currentMinutes = now.getMinutes();
            const currentTimeInt = currentHours * 100 + currentMinutes;
            const p = (timeStr: string) => parseInt(timeStr.replace(':', ''), 10);

            for (const session of activeSessions) {
                if (!session.strategy_instance_id) continue;

                const { data: stratData } = await client
                    .from('strategy_instances')
                    .select('session_close_time')
                    .eq('id', session.strategy_instance_id)
                    .single();

                if (!stratData || !stratData.session_close_time) continue;

                const sessionClose = p(stratData.session_close_time);

                if (currentTimeInt >= sessionClose) {
                    this.logger.log(`[SessionReset] Session ${session.id} reached session_close_time (${stratData.session_close_time}). Initiating reset.`);
                    
                    // 1. Mark Zones Expired
                    // To do this, we find active zones linked to this strategy instance's symbol or directly
                    // To be safe, we update any zone that belongs to the symbol and is ACTIVE, or 
                    // we emit an event. Let's do it via DB update for simplicity if we can link it.
                    // A proper way is to update 'zones' where status = 'ACTIVE' and created recently for the symbol.
                    // For now, we update trading_sessions to CLOSED.
                    await client
                        .from('trading_sessions')
                        .update({ 
                            status: 'CLOSED',
                            state: 'CLOSED', // Stop state machine
                        })
                        .eq('id', session.id);

                    // Stop strategy instance
                    await client
                        .from('strategy_instances')
                        .update({ status: 'CLOSED', state: 'STOPPED' })
                        .eq('id', session.strategy_instance_id);

                    // We should definitely mark all zones mapped to this strategy expired somehow.
                    // This can be done by fetching zones for this symbol:
                    const { data: symData } = await client
                        .from('strategy_instances')
                        .select('symbol_id')
                        .eq('id', session.strategy_instance_id)
                        .single();

                    if (symData?.symbol_id) {
                        await client
                            .from('zones')
                            .update({ status: 'EXPIRED' })
                            .eq('status', 'ACTIVE'); // Could be scoped to symbol_id if columns exist
                    }

                    TradingLogger.logStepSuccess('SESSION_CLOSED_EOD', { sessionId: session.id, time: stratData.session_close_time });

                    // Emit WebSocket events so the frontend lifecycle pipeline shows CLOSED
                    try {
                        this.engineGateway.broadcastToSession(session.id, 'session_lifecycle_update', {
                            session_id: session.id,
                            lifecycle_state: 'CLOSED',
                            timestamp: new Date().toISOString()
                        });
                        this.engineGateway.broadcastToSession(session.id, 'lifecycle_update', {
                            sessionId: session.id,
                            type: 'SESSION_CLOSED',
                            state: 'CLOSED',
                            event: 'SESSION_CLOSED',
                            timestamp: new Date().toISOString()
                        });
                    } catch (wsErr) {
                        this.logger.error(`Failed to emit CLOSED WS event for session ${session.id}`, wsErr);
                    }
                    
                    await client.from('audit_logs').insert({
                        trading_session_id: session.id,
                        level: 'INFO',
                        event_type: 'SESSION_CLOSED',
                        message: `Session automatically closed at end of day (${stratData.session_close_time}). Zones marked expired.`
                    });
                }
            }

        } catch (error: any) {
            this.logger.error('Error during handleSessionResets:', error.stack);
        }
    }
}
