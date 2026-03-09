import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';

@Injectable()
export class TradeCountLimiter {
    private readonly logger = new Logger(TradeCountLimiter.name);
    private readonly MAX_TRADES = 2;

    constructor(private readonly supabaseService: SupabaseService) {}

    /**
     * Checks if a zone has reached its maximum allowed trades.
     * Prevents infinite trading within the same zone.
     * @returns boolean True if trading is allowed, False if limit reached.
     */
    async isTradeAllowed(zoneGroupId: string): Promise<boolean> {
        const client = this.supabaseService.getAdminClient();
        if (!client) return false;

        try {
            const { data, error } = await client
                .from('zones')
                .select('trade_count, status')
                .eq('zone_group_id', zoneGroupId)
                .limit(1)
                .single();

            if (error || !data) {
                this.logger.error(`Error checking trade count for zone group ${zoneGroupId}`);
                return false;
            }

            if (data.status === 'CONSUMED') {
                this.logger.warn(`[TradeLimiter] Zone group ${zoneGroupId} is already CONSUMED.`);
                return false;
            }

            const currentCount = data.trade_count || 0;
            this.logger.log(`[TradeLimiter] Zone group trade count check: ${currentCount}/${this.MAX_TRADES}`);

            if (currentCount >= this.MAX_TRADES) {
                this.logger.warn(`[TradeLimiter] Max trade limit reached for zone group ${zoneGroupId}. Disabling further breakouts.`);
                return false;
            }

            return true;
        } catch (error: any) {
            this.logger.error(`Error in isTradeAllowed for zone group ${zoneGroupId}:`, error.stack);
            return false;
        }
    }
}
