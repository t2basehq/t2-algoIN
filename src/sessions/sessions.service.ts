import { Injectable, InternalServerErrorException, NotFoundException, Logger, BadRequestException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { DhanSyncService } from '../services/dhan-sync.service.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SessionEvents, SessionState, SessionStartedEvent } from './session.events.js';
import { TradingLogger } from '../common/logger/trading.logger.js';
import { EngineGateway } from '../websocket/engine.gateway.js';

// Assuming StartSessionDto is defined elsewhere or needs to be added
interface StartSessionDto {
    userId: string;
    strategyId: string;
    symbolId: string;
}
import { SessionStatusDto } from './dto/session-status.dto.js';
import { NotificationService } from '../notifications/notification.service.js';

@Injectable()
export class SessionsService {
    private readonly logger = new Logger(SessionsService.name);

    constructor(
        private readonly supabase: SupabaseService,
        private readonly dhanSyncService: DhanSyncService,
        private readonly eventEmitter: EventEmitter2,
        private readonly notificationService: NotificationService,
        private readonly engineGateway: EngineGateway,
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
        // Fetch symbol name for friendly logging
        const { data: symbolData } = await client
            .from('symbols')
            .select('symbol')
            .eq('id', dto.symbolId)
            .single();
        const symbolName = symbolData?.symbol || dto.symbolId;

        // Fetch strategy name
        const { data: stratData } = await client
            .from('strategies')
            .select('name')
            .eq('id', dto.strategyId)
            .single();
        const strategyName = stratData?.name || dto.strategyId;

        // 3. Insert audit log
        await client.from('audit_logs').insert({
            trading_session_id: newSession.id,
            level: 'INFO',
            event_type: SessionEvents.SESSION_STARTED,
            message: `Session started for ${symbolName}.`,
            context: { strategyId: dto.strategyId }
        });

        // 4. Emit Event
        this.eventEmitter.emit(SessionEvents.SESSION_STARTED, {
            sessionId: newSession.id,
            symbolId: dto.symbolId
        } as SessionStartedEvent);

        // Notify via Telegram/UI (single canonical notification — no duplicate from listener)
        this.notificationService.enqueueNotification({
            userId: dto.userId,
            event_type: 'SESSION_STARTED',
            level: 'INFO',
            message: 'Trading session started',
            metadata: {
                symbol: symbolName,
                strategy: strategyName,
                start_time: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
            }
        }).catch(err => {
            this.logger.error(`Failed to send SESSION_STARTED notification: ${err.message}`);
        });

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

        // Try to send notification
        if (data.user_id && data.symbol_id) {
            // Fetch symbol name for friendly logging
            (async () => {
                try {
                    const res = await client.from('symbols')
                        .select('symbol')
                        .eq('id', data.symbol_id)
                        .single();

                    const symbolName = res.data?.symbol || data.symbol_id;
                    await this.notificationService.notify({
                        userId: data.user_id,
                        type: 'SESSION_STOPPED',
                        channels: ['TELEGRAM', 'UI'],
                        data: {
                            symbol: symbolName
                        }
                    });
                } catch (e) {
                    // Ignore background notification failure
                }
            })();
        }

        // Emit WebSocket events so the frontend lifecycle pipeline shows CLOSED
        try {
            this.engineGateway.broadcastToSession(sessionId, 'session_lifecycle_update', {
                session_id: sessionId,
                lifecycle_state: 'CLOSED',
                timestamp: new Date().toISOString()
            });
            this.engineGateway.broadcastToSession(sessionId, 'lifecycle_update', {
                sessionId,
                type: 'SESSION_CLOSED',
                state: 'CLOSED',
                event: 'SESSION_CLOSED',
                timestamp: new Date().toISOString()
            });
            this.logger.log(`[StopSession] Emitted CLOSED lifecycle events for session ${sessionId}`);
        } catch (wsErr) {
            this.logger.error(`Failed to emit CLOSED WS event for session ${sessionId}`, wsErr);
        }

        return data;
    }

    async getSessionStatus(sessionId: string): Promise<SessionStatusDto> {
        const client = this.supabase.getServiceRoleClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        // 1. Fetch main session
        const { data: session, error: sessionErr } = await client
            .from('trading_sessions')
            .select('state')
            .eq('id', sessionId)
            .single();

        if (sessionErr || !session) {
            throw new NotFoundException('Trading session not found');
        }

        const dto = new SessionStatusDto();
        dto.session_state = session.state;

        // 2. We only fetch sub-entities if state has advanced beyond INITIAL
        if (session.state !== SessionState.INITIAL) {
            // Find highest zone group ID for this session
            const { data: zones } = await client
                .from('zones')
                .select('zone_group_id, high, low, zone_type')
                .eq('trading_session_id', sessionId)
                .order('created_at', { ascending: false })
                .limit(2); // expect 1 high, 1 low

            if (zones && zones.length > 0) {
                const highZone = zones.find(z => z.zone_type === 'HIGH');
                const lowZone = zones.find(z => z.zone_type === 'LOW');

                if (highZone && lowZone) {
                    const zoneHighVal = Number(highZone.high);
                    const zoneLowVal = Number(lowZone.low);

                    dto.zone = {
                        high: zoneHighVal,
                        low: zoneLowVal,
                        width: Math.abs(zoneHighVal - zoneLowVal),
                        trade_count: 0 // Optional, default to 0 as we aren't fetching it
                    };

                    const groupId = highZone.zone_group_id;

                    // 3. Fetch strikes if STRIKE_SELECTED or later
                    if (session.state !== SessionState.ZONE_FOUND) {
                        const { data: strikes } = await client
                            .from('strike_selections')
                            .select('id, atm_price, option_type, option_contract_id')
                            .eq('zone_group_id', groupId);

                        if (strikes && strikes.length > 0) {
                            const ce = strikes.find(s => s.option_type === 'CE');
                            const pe = strikes.find(s => s.option_type === 'PE');

                            if (ce && pe) {
                                dto.strikes = { ce: ce.atm_price, pe: pe.atm_price };

                                // 4. Fetch SL if SL_CALCULATED or later
                                if (session.state !== SessionState.PREMIUM_FETCHED && session.state !== SessionState.STRIKE_SELECTED) {
                                    const optionIds = strikes.map(s => s.option_contract_id).filter(Boolean);
                                    if (optionIds.length > 0) {
                                        const { data: sls } = await client
                                            .from('zone_sl_levels')
                                            .select('option_contract_id, sl_price')
                                            .in('option_contract_id', optionIds);

                                        if (sls && sls.length > 0) {
                                            const ceSl = sls.find(s => s.option_contract_id === ce.option_contract_id);
                                            const peSl = sls.find(s => s.option_contract_id === pe.option_contract_id);

                                            if (ceSl && peSl) {
                                                dto.sl = { ce: ceSl.sl_price, pe: peSl.sl_price };
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        return dto;
    }

    async getWinRateStats(sessionId: string) {
        const client = this.supabase.getServiceRoleClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        // We use the postgres aggregate query using the direct SQL RPC if we had one,
        // However Supabase JS client doesn't support COUNT(*) FILTER directly via fluent API.
        // The most accurate way is calling an RPC or using simple JS aggregation since trades per session are small.

        // Or we can query all CLOSED trades for this session:
        const { data: trades, error } = await client
            .from('trades')
            .select('is_win')
            .eq('trading_session_id', sessionId)
            .eq('status', 'CLOSED');

        if (error) {
            throw new InternalServerErrorException(`Failed to fetch win rate stats: ${error.message}`);
        }

        const totalTrades = trades?.length || 0;
        const winTrades = trades?.filter(t => t.is_win === true).length || 0;
        const lossTrades = trades?.filter(t => t.is_win === false).length || 0;

        // Calculate win rate, avoiding division by zero
        const winRate = totalTrades > 0 ? Number(((winTrades * 100.0) / totalTrades).toFixed(2)) : 0;

        return {
            totalTrades,
            winTrades,
            lossTrades,
            winRate
        };
    }

    async getUserTrades(userId: string) {
        const client = this.supabase.getAdminClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        // 1. Fetch user's sessions safely
        const { data: sessions, error: sessionError } = await client
            .from('trading_sessions')
            .select('id')
            .eq('user_id', userId);

        if (sessionError) {
            throw new InternalServerErrorException(sessionError.message);
        }

        const sessionIds = sessions?.map((s: any) => s.id) || [];

        // 2. Fetch all completed trades for these sessions
        let trades: any[] = [];
        if (sessionIds.length > 0) {
            const { data: tradeData, error: tradesError } = await client
                .from('trades')
                .select('*')
                .in('trading_session_id', sessionIds)
                .not('is_win', 'is', null)
                .order('created_at', { ascending: false });

            if (tradesError) {
                throw new InternalServerErrorException(tradesError.message);
            }
            trades = tradeData || [];
        }

        // 3. Calculate metrics
        let totalTrades = 0;
        let totalWins = 0;
        let totalLosses = 0;
        let totalPnl = 0;

        const formatCurrency = (val: number) => `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

        const tradeHistory = trades.map(t => {
            totalTrades++;
            
            let pnl = t.pnl || 0;
            if (pnl === 0 && t.entry_price && t.exit_price) {
                pnl = (t.exit_price - t.entry_price) * (t.breakout_side === 'SHORT' ? -1 : 1);
                if (t.quantity) {
                     pnl *= t.quantity;
                }
            }

            totalPnl += pnl;

            if (t.is_win === true) {
                totalWins++;
            } else if (t.is_win === false) {
                totalLosses++;
            }

            return {
                trade_id: `#TR-${t.id.split('-')[0].toUpperCase()}`,
                entry_time: t.entry_time ? new Date(t.entry_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : '-',
                exit_time: t.exit_time ? new Date(t.exit_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : '-',
                entry_price: t.entry_price ? formatCurrency(t.entry_price) : '-',
                exit_price: t.exit_price ? formatCurrency(t.exit_price) : '-',
                quantity: t.quantity || 0,
                individual_pnl: pnl > 0 ? `+${formatCurrency(pnl)}` : formatCurrency(pnl),
                result: t.is_win === true ? 'Win' : (t.is_win === false ? 'Loss' : 'Neutral')
            };
        });

        const winRate = totalTrades > 0 ? Math.round((totalWins / totalTrades) * 100) : 0;
        
        const formattedTotalPnl = totalPnl >= 0 
            ? `+₹${totalPnl.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
            : `-₹${Math.abs(totalPnl).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

        return {
            total_trades: totalTrades,
            total_wins: totalWins,
            total_loss: totalLosses,
            winrate: `${winRate}%`,
            total_pnl: formattedTotalPnl,
            trade_history: tradeHistory
        };
    }
}

