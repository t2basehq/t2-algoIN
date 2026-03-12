import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';
import { EngineGateway } from '../websocket/engine.gateway.js';
import { SessionState, SessionStateType } from './session.events.js';

@Injectable()
export class SessionStateManager {
    private readonly logger = new Logger(SessionStateManager.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly engineGateway: EngineGateway
    ) {}

    /**
     * Safely update session state and add audit log.
     */
    async transitionState(
        sessionId: string,
        newState: SessionStateType,
        event: string,
        level: 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS',
        message: string,
        context: any,
        metadata?: { zoneGroupId?: string, optionContractId?: string }
    ): Promise<boolean> {
        const client = this.supabaseService.getServiceRoleClient();
        if (!client) {
            this.logger.error('Failed to get Supabase client for state update.');
            return false;
        }

        try {
            this.logger.log(`[SessionState] Transitioning session ${sessionId} to ${newState}`);

            // Determine field updates depending on state
            const updatePayload: any = { state: newState };
            if (newState === SessionState.SEARCH_NEW_ZONE) {
                updatePayload.search_zone_started_at = new Date().toISOString();
            } else if (newState === SessionState.ZONE_FOUND || newState === SessionState.INITIAL) {
                updatePayload.search_zone_started_at = null;
            }

            // Update State
            await client
                .from('trading_sessions')
                .update(updatePayload)
                .eq('id', sessionId);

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

            this.engineGateway.broadcastToSession(sessionId, 'session_lifecycle_update', {
                session_id: sessionId,
                lifecycle_state: newState,
                timestamp: new Date().toISOString()
            });
            
            this.engineGateway.broadcastToSession(sessionId, 'audit_log', logEntry);

            return true;
        } catch (error) {
            this.logger.error(`Failed to update state to ${newState} for session ${sessionId}:`, error);
            return false;
        }
    }
}
