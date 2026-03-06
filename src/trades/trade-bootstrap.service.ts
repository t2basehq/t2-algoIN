import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { TradeMonitorService } from './trade-monitor.service.js';
import { ActiveTrade } from './types/trade-monitor.types.js';

@Injectable()
export class TradeBootstrapService implements OnModuleInit {
    private readonly logger = new Logger(TradeBootstrapService.name);

    constructor(
        private readonly supabase: SupabaseService,
        private readonly monitorService: TradeMonitorService
    ) {}

    async onModuleInit() {
        this.logger.log(`[Trade Bootstrap] Scanning for OPEN or PENDING trades to resume monitoring...`);
        try {
            await this.reloadActiveTrades();
        } catch (error) {
            this.logger.error(`[Trade Bootstrap] Failed to reload active trades on startup:`, error);
        }
    }

    private async reloadActiveTrades() {
        const client = this.supabase.getAdminClient();
        if (!client) return;

        // Fetch trades that are not closed
        const { data: activeTrades, error } = await client
            .from('trades')
            .select(`
                *,
                strategy_instances ( user_id ),
                option_contracts (*)
            `)
            .in('status', ['ACTIVE', 'PENDING']);

        if (error) {
            this.logger.error(`Failed DB query for active trades: ${error.message}`);
            return;
        }

        if (!activeTrades || activeTrades.length === 0) {
            this.logger.log(`[Trade Bootstrap] No active trades found.`);
            return;
        }

        this.logger.log(`[Trade Bootstrap] Found ${activeTrades.length} active trades. Securing user dhan client IDs...`);
        
        // Map user profile client ids efficiently
        const userIds = [...new Set(activeTrades.map(t => t.strategy_instances?.user_id).filter(id => !!id))];
        const dhanClientMap = new Map<string, string>();
        
        if (userIds.length > 0) {
            const { data: profiles } = await client.from('profiles').select('id, dhan_client_id').in('id', userIds);
            profiles?.forEach(p => { if(p.dhan_client_id) dhanClientMap.set(p.id, p.dhan_client_id); });
        }

        let loaded = 0;
        for (const record of activeTrades) {
            const optionContract = record.option_contracts;
            const userId = record.strategy_instances?.user_id;
            const dhanClientId = userId ? dhanClientMap.get(userId) || 'UNKNOWN' : 'UNKNOWN';

            if (!optionContract || !optionContract.security_id || !optionContract.underlying_symbol_id) {
                this.logger.warn(`Skipping trade ${record.id} due to missing contract definitions in DB.`);
                continue;
            }

            const tradeObj: ActiveTrade = {
                tradeId: record.id,
                tradingSessionId: record.trading_session_id,
                spotSecurityId: String(optionContract.underlying_symbol_id), // Wait: underlying_symbol_id is UUID. We need the actual instrument securityId. Will solve below.
                optionSecurityId: String(optionContract.security_id),
                entryPremium: Number(record.entry_price || 0),
                stopLossPremium: Number(record.sl_price || 0),
                spotEntry: Number(record.spot_entry || 0),
                spotTarget: Number(record.spot_target || 0),
                quantity: Number(record.quantity || 1),
                optionType: record.option_type,
                transactionType: 'BUY', // default assumption
                dhanClientId
            };

            // Fix the spot security ID lookup
            const { data: symbolData } = await client.from('symbols').select('security_id').eq('id', optionContract.underlying_symbol_id).single();
            if (symbolData?.security_id) {
                tradeObj.spotSecurityId = String(symbolData.security_id);
                this.monitorService.registerTrade(tradeObj);
                loaded++;
            } else {
                this.logger.warn(`Skipping trade ${record.id} due to missing symbol security_id.`);
            }
        }

        this.logger.log(`[Trade Bootstrap] Successfully reloaded ${loaded} trades into Real-Time Monitor.`);
    }
}
