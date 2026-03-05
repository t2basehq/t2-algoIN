import { Injectable, InternalServerErrorException, NotFoundException, Logger, BadRequestException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { DhanSyncService } from '../services/dhan-sync.service.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SessionEvents, SessionState, SessionStartedEvent } from './session.events.js';
import { TradingLogger } from '../common/logger/trading.logger.js';

// Assuming StartSessionDto is defined elsewhere or needs to be added
interface StartSessionDto {
    userId: string;
    strategyId: string;
    symbolId: string;
}

@Injectable()
export class SessionsService {
    private readonly logger = new Logger(SessionsService.name);

    constructor(
        private readonly supabase: SupabaseService,
        private readonly dhanSyncService: DhanSyncService,
        private readonly eventEmitter: EventEmitter2,
    ) { }

    async getSessions(userId: string) {
        const client = this.supabase.getServiceRoleClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        // Fetch sessions and their related strategy instances
        const { data: sessions, error } = await client
            .from('trading_sessions')
            .select(`
                *,
                strategy_instance:strategy_instance_id (*)
            `)
            .eq('user_id', userId)
            .order('started_at', { ascending: false });

        if (error) {
            throw new InternalServerErrorException(error.message);
        }

        if (!sessions || sessions.length === 0) return [];

        // Extract unique IDs to fetch related names manually to bypass schema cache errors
        const symbolIds = [...new Set(sessions.map(s => s.symbol_id).filter(Boolean))];
        const strategyIds = [...new Set(sessions.map(s => s.strategy_instance?.strategy_id).filter(Boolean))];

        const [symbolsRes, strategiesRes] = await Promise.all([
            symbolIds.length > 0 ? client.from('symbols').select('id, symbol').in('id', symbolIds) : { data: [] },
            strategyIds.length > 0 ? client.from('strategies').select('id, name, type').in('id', strategyIds) : { data: [] }
        ]);

        const symbolMap = new Map((symbolsRes.data || []).map(s => [s.id, s]));
        const strategyMap = new Map((strategiesRes.data || []).map(s => [s.id, s]));

        // Stitch the names back into each object
        return sessions.map(session => {
            const enrichedSession: any = { ...session };
            if (enrichedSession.strategy_instance) {
                enrichedSession.strategy_instance.symbols = symbolMap.get(session.symbol_id) || null;
                enrichedSession.strategy_instance.strategies = strategyMap.get(enrichedSession.strategy_instance.strategy_id) || null;
            }
            return enrichedSession;
        });
    }

    async startSession(dto: StartSessionDto) {
        TradingLogger.logStepStart('SESSION_START', { strategy_id: dto.strategyId, symbol_id: dto.symbolId });
        const client = this.supabase.getServiceRoleClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        // 1. Fetch strategy instance to get opening balance (capital)
        const { data: instance, error: instanceError } = await client
            .from('strategy_instances')
            .select('id, capital')
            .eq('user_id', dto.userId)
            .eq('strategy_id', dto.strategyId)
            .eq('symbol_id', dto.symbolId)
            .single();

        if (instanceError) {
            if (instanceError.code === 'PGRST116') {
                throw new NotFoundException('Strategy instance not found for this user and symbol');
            }
            throw new InternalServerErrorException(instanceError.message);
        }

        // 2. Check if there's already an active/initial session for this instance
        const { data: existingSession, error: existingError } = await client
            .from('trading_sessions')
            .select('id')
            .eq('strategy_instance_id', instance.id)
            .eq('status', 'ACTIVE')
            .maybeSingle();

        if (existingError) {
            this.logger.error('Error checking existing sessions', existingError);
        }

        if (existingSession) {
            throw new InternalServerErrorException('An active trading session already exists for this instrument and strategy.');
        }

        // 3. Create new trading session
        const { data: newSession, error: sessionError } = await client
            .from('trading_sessions')
            .insert({
                user_id: dto.userId,
                strategy_instance_id: instance.id,
                symbol_id: dto.symbolId,
                status: 'ACTIVE',
                state: SessionState.INITIAL,
                opening_balance: instance.capital || 0,
                started_at: new Date().toISOString(),
            })
            .select()
            .single();

        if (sessionError || !newSession) {
            TradingLogger.logStepError('SESSION_CREATION_FAILED', sessionError || 'Failed to parse session insert');
            throw new BadRequestException(`Failed to create trading session: ${sessionError?.message || 'Unknown error'}`);
        }

        TradingLogger.logStepSuccess('SESSION_CREATED', { session_id: newSession.id });
        this.logger.log(`Session created with ID: ${newSession.id}`);

        // 3. Insert audit log
        await client.from('audit_logs').insert({
            trading_session_id: newSession.id,
            level: 'INFO',
            event_type: SessionEvents.SESSION_STARTED,
            message: `Session started for symbol ${dto.symbolId}`,
            context: { strategyId: dto.strategyId }
        });

        // 4. Emit Event
        this.eventEmitter.emit(SessionEvents.SESSION_STARTED, {
            sessionId: newSession.id,
            symbolId: dto.symbolId
        } as SessionStartedEvent);
        
        TradingLogger.logStepSuccess('SESSION_EVENT_EMITTED', { session_id: newSession.id, event: SessionEvents.SESSION_STARTED });

        // 5. Automatically backfill historical structural data for this session to perfectly align with cron logic.
        // We let this run asynchronously so it doesn't block the API return time.
        this.dhanSyncService.backfillSessionCandles(newSession.id, new Date(newSession.started_at))
            .catch(err => {
                this.logger.error(`Background backfill failed for newly started session ${newSession.id}`, err);
            });

        return newSession;
    }

    async stopSession(sessionId: string) {
        const client = this.supabase.getServiceRoleClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        const { data, error } = await client
            .from('trading_sessions')
            .update({
                status: 'CLOSED',
                ended_at: new Date().toISOString(),
                closing_balance: null, // As requested, set to null for now
            })
            .eq('id', sessionId)
            .select()
            .single();

        if (error) {
            if (error.code === 'PGRST116') {
                throw new NotFoundException('Trading session not found');
            }
            throw new InternalServerErrorException(error.message);
        }

        return data;
    }
}
