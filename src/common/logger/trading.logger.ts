import { Logger as NestLogger, Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SessionEvents } from '../../sessions/session.events.js';

@Injectable()
export class TradingLogger extends NestLogger {
    constructor() {
        super('TradingEngine');
    }

    /**
     * Standard block for tracking the start of any discrete Pipeline Stage 
     */
    static logStepStart(step: string, data?: any) {
        if (data) {
           NestLogger.log(`[ENGINE START] ${step} | ${JSON.stringify(data)}`, 'TradingEngine');
        } else {
           NestLogger.log(`[ENGINE START] ${step}`, 'TradingEngine');
        }
    }

    /**
     * Standard block confirming successful completion of a Pipeline Stage
     */
    static logStepSuccess(step: string, data?: any) {
        if (data) {
           NestLogger.log(`[ENGINE SUCCESS] ${step} | ${JSON.stringify(data)}`, 'TradingEngine');
        } else {
           NestLogger.log(`[ENGINE SUCCESS] ${step}`, 'TradingEngine');
        }
    }

    /**
     * Standard block tracking a hard failure in a Pipeline Stage 
     */
    static logStepError(step: string, error: any, data?: any) {
        let meta = data ? `| ${JSON.stringify(data)} ` : '';
        NestLogger.error(`[ENGINE ERROR] ${step} ${meta}`, error?.stack || error, 'TradingEngine');
    }

    /**
     * Miscellaneous structured log (e.g. tracking Redis lock acquirement without starting a broad 'Stage')
     */
    static logInfo(message: string, data?: any) {
        if (data) {
           NestLogger.log(`[ENGINE] ${message} | ${JSON.stringify(data)}`, 'TradingEngine');
        } else {
           NestLogger.log(`[ENGINE] ${message}`, 'TradingEngine');
        }
    }

    /**
     * Standard block tracking full lifecycle events locally and to audit_logs
     */
    static async logLifecycle(
        client: SupabaseClient,
        sessionId: string,
        eventType: string,
        level: 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS',
        context?: any,
        metadata?: { zoneGroupId?: string, optionContractId?: string, tradeId?: string }
    ) {
        // Log locally
        if (level === 'ERROR') {
            NestLogger.error(`[LIFECYCLE ERROR] ${eventType} | session: ${sessionId}`, JSON.stringify({ ...context, ...metadata }), 'TradingLogger.Lifecycle');
        } else {
            NestLogger.log(`[LIFECYCLE ${level}] ${eventType} | session: ${sessionId}`, 'TradingLogger.Lifecycle');
        }

        try {
            await client.from('audit_logs').insert({
                trading_session_id: sessionId,
                zone_group_id: metadata?.zoneGroupId || null,
                option_contract_id: metadata?.optionContractId || null,
                level,
                event_type: eventType,
                message: `Lifecycle: ${eventType}`,
                context: {
                    ...context,
                    tradeId: metadata?.tradeId
                }
            });
        } catch (error: any) {
            NestLogger.error(`Failed to insert audit_log for event ${eventType}`, error.stack, 'TradingLogger.logLifecycle');
        }
    }
}
