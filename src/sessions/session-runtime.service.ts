import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { LifecycleEmitterService } from '../automation/websocket/lifecycle-emitter.service.js';

@Injectable()
export class SessionRuntimeService {
    private readonly logger = new Logger(SessionRuntimeService.name);

    constructor(
        private readonly supabase: SupabaseService,
        private readonly wsEmitter: LifecycleEmitterService
    ) {}

    async getSessionRuntime(sessionId: string) {
        const client = this.supabase.getAdminClient();
        
        const { data: session, error: sessionErr } = await client
            .from('trading_sessions')
            .select('*')
            .eq('id', sessionId)
            .single();

        if (sessionErr || !session) {
            this.logger.error(`Session not found: ${sessionId}`);
            return null;
        }

        const { data: strategy, error: stratErr } = await client
            .from('strategy_instances')
            .select('*')
            .eq('id', session.strategy_instance_id)
            .single();

        if (stratErr || !strategy) {
            this.logger.error(`Strategy not found for session: ${sessionId}`);
            return null;
        }

        const now = new Date();
        const currentHours = now.getHours();
        const currentMinutes = now.getMinutes();
        const currentTimeInt = currentHours * 100 + currentMinutes;

        const p = (timeStr: string) => timeStr ? parseInt(timeStr.replace(':', ''), 10) : 0;

        const mStart = p(strategy.morning_start_time);
        const mEnd = p(strategy.morning_end_time);
        const aStart = p(strategy.afternoon_start_time);
        const aEnd = p(strategy.afternoon_end_time);
        const closeTime = p(strategy.session_close_time);

        const morningActive = currentTimeInt >= mStart && currentTimeInt <= mEnd;
        const afternoonActive = currentTimeInt >= aStart && currentTimeInt <= aEnd;
        
        const entryAllowed = strategy.ignore_time_rules || morningActive || afternoonActive;
        const exitAllowed = strategy.ignore_time_rules || currentTimeInt <= closeTime;

        const currentTimeStr = [
            now.getHours().toString().padStart(2, '0'),
            now.getMinutes().toString().padStart(2, '0'),
            now.getSeconds().toString().padStart(2, '0')
        ].join(':');

        return {
            sessionId: session.id,
            state: session.status || session.state || 'INITIAL',
            tradingDate: session.trading_date || new Date().toISOString().split('T')[0],
            mode: strategy.mode || 'MOCK',
            tradesTaken: session.trades_taken || 0,
            currentTime: currentTimeStr,
            morningSession: {
                start: strategy.morning_start_time,
                end: strategy.morning_end_time,
                active: morningActive
            },
            afternoonSession: {
                start: strategy.afternoon_start_time,
                end: strategy.afternoon_end_time,
                active: afternoonActive
            },
            sessionClose: strategy.session_close_time,
            entryAllowed,
            exitAllowed,
            ignoreTimeRules: strategy.ignore_time_rules
        };
    }

    isEntryAllowed(strategy: any): boolean {
        if (strategy.ignore_time_rules) return true;

        const now = new Date();
        const currentHours = now.getHours();
        const currentMinutes = now.getMinutes();
        const currentTimeInt = currentHours * 100 + currentMinutes;

        const p = (timeStr: string) => timeStr ? parseInt(timeStr.replace(':', ''), 10) : 0;

        const mStart = p(strategy.morning_start_time);
        const mEnd = p(strategy.morning_end_time);
        const aStart = p(strategy.afternoon_start_time);
        const aEnd = p(strategy.afternoon_end_time);

        const isMorning = currentTimeInt >= mStart && currentTimeInt <= mEnd;
        const isAfternoon = currentTimeInt >= aStart && currentTimeInt <= aEnd;

        return isMorning || isAfternoon;
    }

    async broadcastRuntimeUpdate(sessionId: string, overriddenState?: string) {
        const payload = await this.getSessionRuntime(sessionId);
        if (payload) {
            if (overriddenState) {
                payload.state = overriddenState;
            }
            this.wsEmitter.emitSessionRuntimeUpdate(sessionId, payload);
        }
    }
}
