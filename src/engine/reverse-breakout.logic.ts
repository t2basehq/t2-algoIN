import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';

@Injectable()
export class ReverseBreakoutLogic {
    private readonly logger = new Logger(ReverseBreakoutLogic.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    /**
     * Checks if the proposed breakout side is valid according to reverse breakout rules.
     * Uses DB records to verify the previous trade on this zone was a STOP_LOSS.
     * @returns boolean True if allowed, false if rejected.
     */
    async isBreakoutAllowed(zoneGroupId: string, proposedSide: 'HIGH' | 'LOW'): Promise<boolean> {
        const client = this.supabaseService.getAdminClient();
        if (!client) return false;

        try {
            const { data: zoneData } = await client
                .from('zones')
                .select('trade_count, first_breakout_side')
                .eq('zone_group_id', zoneGroupId)
                .limit(1)
                .single();

            const count = zoneData?.trade_count || 0;
            const firstSide = zoneData?.first_breakout_side;

            // If it's the very first trade on this zone, any side is allowed
            if (count === 0) {
                return true;
            }

            // By rule, only max 2 trades. If it's the second trade, it must be the OPPOSITE side.
            if (count === 1) {
                if (firstSide === proposedSide) {
                    this.logger.warn(`[ReverseBreakout] Denied. First breakout was ${firstSide}, proposed is ${proposedSide}. Must be opposite.`);
                    return false;
                }
                
                // Let's also verify that the previous trade actually hit STOP_LOSS (per user request)
                // We find the last TRADE on this zone group
                const { data: lastTradeData } = await client
                    .from('trades')
                    .select('exit_reason')
                    .eq('zone_group_id', zoneGroupId)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .single();

                if (lastTradeData && lastTradeData.exit_reason !== 'STOP_LOSS') {
                    this.logger.warn(`[ReverseBreakout] Denied. Previous trade hit ${lastTradeData.exit_reason}, not STOP_LOSS.`);
                    return false;
                }

                this.logger.log(`[ReverseBreakout] Allowed. Reverse breakout ${proposedSide} validated.`);
                return true;
            }

            return false; // Should not reach here if TradeLimiter works (max 2)
        } catch (error: any) {
            this.logger.error(`Error in isBreakoutAllowed for zone group ${zoneGroupId}:`, error.stack);
            return false;
        }
    }
}
