import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from './supabase.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { timeExitQueue } from '../queues/time-exit.queue.js';

@Injectable()
export class TradeExitService {
    private readonly logger = new Logger(TradeExitService.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly notificationService: NotificationService
    ) { }

    async executeExit(trade: any, reason: string) {
        this.logger.log(`Executing manual/time exit for trade: ${trade.id}, reason: ${reason}`);

        // Get admin client
        const client = this.supabaseService.getAdminClient();
        if (!client) {
            this.logger.error('No database client available.');
            return;
        }

        // Cancel the unused job to prevent double-execution
        try {
            await timeExitQueue.remove(`time-exit-${trade.id}`);
            this.logger.log(`Removed delayed job time-exit-${trade.id}`);
        } catch (jobErr) {
            this.logger.warn(`Failed to remove job time-exit-${trade.id} (may not exist)`);
        }

        // Get option premium to calculate exit price (fallback to 0)
        let exitPrice = 0;
        let pnl = 0;

        // In a real scenario we'd query the live option price here!
        // We will just use the active premium or fallback.
        try {
            const { data: latestCandles } = await client
                .from('option_candles_5m')
                .select('close')
                .eq('option_contract_id', trade.option_contract_id)
                .order('time', { ascending: false })
                .limit(1);
            if (latestCandles && latestCandles.length > 0) {
                exitPrice = Number(latestCandles[0].close);
                if (trade.entry_price && exitPrice) {
                    pnl = (exitPrice - Number(trade.entry_price)) * Number(trade.quantity || 15);
                }
            }
        } catch (e) {
            this.logger.warn(`Error fetching exit price: ${e}`);
        }

        const isWin = reason === 'TARGET_HIT';

        // Update Database
        const { error } = await client
            .from('trades')
            .update({
                status: "CLOSED",
                forced_exit: true,
                exit_reason: reason,
                exit_price: exitPrice,
                exit_time: new Date().toISOString(),
                is_win: isWin
            })
            .eq("id", trade.id);

        if (error) {
            this.logger.error(`Error updating trade to CLOSED: ${error.message}`);
            return;
        }

        this.logger.log(`Trade ${trade.id} closed. Exit price: ${exitPrice}, PnL: ${pnl}`);

        // Get symbol name for notification
        let symbolStr = trade.option_contract_id || 'UNKNOWN';
        try {
            const { data: strategyData } = await client
                .from('strategy_instances')
                .select('symbol_id')
                .eq('id', trade.strategy_instance_id)
                .single();
            if (strategyData?.symbol_id) {
                const { data: symbolData } = await client
                    .from('symbols')
                    .select('symbol')
                    .eq('id', strategyData.symbol_id)
                    .single();
                if (symbolData?.symbol) {
                    symbolStr = symbolData.symbol;
                }
            }
        } catch (e) { }

        const userSession = await client.from('trading_sessions').select('user_id').eq('id', trade.trading_session_id).single();
        const userId = userSession?.data?.user_id || 'system';

        // Send Notification
        await this.notificationService.notify({
            userId: userId,
            type: "TIME_EXIT",
            channels: ["TELEGRAM", "UI"],
            data: {
                symbol: symbolStr,
                entry: trade.entry_price,
                exit: exitPrice,
                pnl: pnl,
                reason: reason
            }
        });
    }
}
