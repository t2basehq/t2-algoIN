import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { ActiveTrade, ExitReason } from './types/trade-monitor.types.js';
import { SupabaseService } from '../services/supabase.service.js';
import { MockExecutionService } from './execution/mock-execution.service.js';
import { BrokerExecutionService } from './execution/broker-execution.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ZoneLifecycleService } from '../zones/zone-lifecycle.service.js';
import { NotificationService } from '../notifications/notification.service.js';

@Injectable()
export class TradeExitService {
    private readonly logger = new Logger(TradeExitService.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly mockExecution: MockExecutionService,
        private readonly brokerExecution: BrokerExecutionService,
        private readonly eventEmitter: EventEmitter2,
        private readonly zoneLifecycleService: ZoneLifecycleService,
        private readonly notificationService: NotificationService
    ) {}

    async executeExit(trade: ActiveTrade, reason: ExitReason, exitPrice: number) {
        this.logger.log(`[Trade Exit] Initiating exit for Trade ${trade.tradeId} due to ${reason} @ ${exitPrice}`);

        // 1. Immediately remove from memory monitoring to prevent duplicate triggers
        this.eventEmitter.emit('UNREGISTER_TRADE', trade.tradeId);

        // 2. Decide the Execution Provider
        const strategyMode = process.env.PRICE_MODE || 'MOCK'; // Assume MOCK by default for now unless specified
        let providerSuccess = false;

        try {
            if (strategyMode === 'MOCK') {
                providerSuccess = await this.mockExecution.executeExit(trade, reason, exitPrice);
            } else {
                providerSuccess = await this.brokerExecution.executeExit(trade, reason, exitPrice);
            }
        } catch (e) {
            this.logger.error(`[Trade Exit] Provider threw error for trade ${trade.tradeId}`, e);
            providerSuccess = false;
        }

        if (!providerSuccess) {
            this.logger.error(`[Trade Exit] Failed to execute via provider. DB updates will not be marked FULLY CLOSED.`);
            // Implement retry logic or dead letter queue here later
            return;
        }

        // 3. Database Update & PnL calculation
        const isBuy = trade.transactionType === 'BUY';
        // PNL formula: (Exit - Entry) * Qty for BUY, (Entry - Exit) * Qty for SELL
        let pnlMultiplier = isBuy ? 1 : -1;
        const pnl = (exitPrice - trade.entryPremium) * trade.quantity * pnlMultiplier;

        const pnlFormatted = Number(pnl.toFixed(2));
        const exitPriceFormatted = Number(exitPrice.toFixed(2));

        const client = this.supabaseService.getAdminClient();
        if (!client) {
            this.logger.error('Database client not available to save exit');
            return;
        }

        const isWin = reason === ExitReason.TARGET_HIT;

        const { data: updatedTrade, error } = await client
            .from('trades')
            .update({
                exit_price: exitPriceFormatted,
                exit_time: new Date().toISOString(),
                exit_reason: reason,
                status: 'CLOSED',
                pnl: pnlFormatted,
                is_win: isWin
            })
            .eq('id', trade.tradeId)
            .select('strategy_instance_id, zone_group_id, breakout_side')
            .single();

        if (error) {
            this.logger.error(`[Trade Exit] Failed to update DB for trade ${trade.tradeId}:`, error);
        } else {
            this.logger.log(`[Trade Exit] DB Updated. Trade ${trade.tradeId} CLOSED. PnL: ${pnlFormatted}`);
            TradingLogger.logStepSuccess('TRADE_CLOSED', { tradeId: trade.tradeId, reason, pnl: pnlFormatted });

            // Mark the zone consumed based on the exit reason
            if (updatedTrade?.zone_group_id && updatedTrade?.breakout_side) {
                if (reason === ExitReason.TARGET_HIT) {
                    await this.zoneLifecycleService.consumeEntireZoneGroup(updatedTrade.zone_group_id);
                } else {
                    await this.zoneLifecycleService.markZoneConsumed({
                        zone_group_id: updatedTrade.zone_group_id,
                        breakout_side: updatedTrade.breakout_side,
                        trading_session_id: trade.tradingSessionId
                    });
                }
            } else {
                this.logger.warn(`[Trade Exit] Could not mark zone consumed. Missing zone_group_id or breakout_side for trade ${trade.tradeId}`);
            }

            // 4. Audit Log
            await client.from('audit_logs').insert({
                trading_session_id: trade.tradingSessionId,
                level: 'SUCCESS',
                event_type: 'TRADE_CLOSED',
                message: `Trade automatically closed due to ${reason}. Exit Price: ${exitPriceFormatted}. PnL: ${pnlFormatted}`,
                context: {
                    tradeId: trade.tradeId,
                    reason,
                    entryPremium: trade.entryPremium,
                    exitPrice: exitPriceFormatted,
                    quantity: trade.quantity,
                    pnl: pnlFormatted
                }
            });

            // 💰 Notification: TRADE_RESULT
            try {
                const { data: sessionData } = await client
                    .from('trading_sessions')
                    .select('user_id, strategy_instance_id')
                    .eq('id', trade.tradingSessionId)
                    .single();

                if (sessionData?.user_id) {
                    // Resolve symbol via strategy_instance (trading_sessions has no symbol_id)
                    let symbolName = 'N/A';
                    if (sessionData.strategy_instance_id) {
                        const { data: strategyData } = await client
                            .from('strategy_instances')
                            .select('symbol_id')
                            .eq('id', sessionData.strategy_instance_id)
                            .single();

                        if (strategyData?.symbol_id) {
                            const { data: symbolData } = await client
                                .from('symbols')
                                .select('symbol')
                                .eq('id', strategyData.symbol_id)
                                .single();
                            symbolName = symbolData?.symbol || 'N/A';
                        }
                    }

                    const normalizedReason = reason === ExitReason.TARGET_HIT ? 'TARGET_HIT' : reason === ExitReason.STOP_LOSS ? 'STOP_LOSS' : reason;
                    const isTP = reason === ExitReason.TARGET_HIT;

                    await this.notificationService.enqueueNotification({
                        event_type: 'TRADE_RESULT',
                        level: isTP ? 'SUCCESS' : 'WARN',
                        message: `Trade closed: ${normalizedReason}`,
                        userId: sessionData.user_id,
                        metadata: {
                            symbol: symbolName,
                            side: trade.optionType || 'N/A',
                            entry_price: trade.entryPremium,
                            exit_price: exitPriceFormatted,
                            pnl: pnlFormatted,
                            reason: normalizedReason
                        }
                    });
                }
            } catch (notifyErr: any) {
                this.logger.warn(`[Trade Exit] TRADE_RESULT notification failed: ${notifyErr.message}`);
            }

            // 5. Emit TRADE_EXIT event
            const emitReason = reason === ExitReason.TARGET_HIT ? 'TARGET' : reason;
            this.eventEmitter.emit('TRADE_EXIT', {
                tradeId: trade.tradeId,
                sessionId: trade.tradingSessionId,
                strategyInstanceId: updatedTrade?.strategy_instance_id,
                zoneGroupId: updatedTrade?.zone_group_id,
                reason: emitReason
            });
        }
    }
}
