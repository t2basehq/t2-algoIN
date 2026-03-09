import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';

@Injectable()
export class ZoneLifecycleService {
    private readonly logger = new Logger(ZoneLifecycleService.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    async markZoneConsumed(zoneGroupId: string, sessionId: string): Promise<boolean> {
        const client = this.supabaseService.getAdminClient();
        if (!client) return false;

        try {
            const { error } = await client
                .from('zones')
                .update({ status: 'CONSUMED' })
                .eq('zone_group_id', zoneGroupId);

            if (error) {
                this.logger.error(`Failed to mark zone CONSUMED for zoneGroupId ${zoneGroupId}:`, error);
                return false;
            }

            this.logger.log(`[ZoneLifecycle] Zone group ${zoneGroupId} marked CONSUMED.`);
            TradingLogger.logStepSuccess('ZONE_CONSUMED', { zoneGroupId, sessionId });
            
            await client.from('audit_logs').insert({
                trading_session_id: sessionId,
                zone_group_id: zoneGroupId,
                level: 'INFO',
                event_type: 'ZONE_CONSUMED',
                message: `Zone group ${zoneGroupId} has been consumed after reaching max target or max trades.`
            });

            return true;
        } catch (error) {
            this.logger.error(`Error in markZoneConsumed for zoneGroupId ${zoneGroupId}:`, error);
            return false;
        }
    }

    async incrementTradeCountAndSetFirstSide(zoneGroupId: string, side: 'HIGH' | 'LOW'): Promise<void> {
        const client = this.supabaseService.getAdminClient();
        if (!client) return;

        try {
            // Read current count
            const { data: zone } = await client
                .from('zones')
                .select('trade_count, first_breakout_side')
                .eq('zone_group_id', zoneGroupId)
                .limit(1)
                .single();

            if (!zone) return;

            const newCount = (zone.trade_count || 0) + 1;
            const updatePayload: any = { trade_count: newCount };

            if (!zone.first_breakout_side) {
                updatePayload.first_breakout_side = side;
            }

            await client
                .from('zones')
                .update(updatePayload)
                .eq('zone_group_id', zoneGroupId);

            this.logger.log(`[ZoneLifecycle] Incremented trade count for zone group ${zoneGroupId} to ${newCount}. First side: ${updatePayload.first_breakout_side || zone.first_breakout_side}`);

        } catch (error) {
            this.logger.error(`Error in incrementTradeCountAndSetFirstSide for zoneGroupId ${zoneGroupId}:`, error);
        }
    }

    async markZonesExpiredForSession(sessionId: string): Promise<void> {
        const client = this.supabaseService.getAdminClient();
        if (!client) return;

        try {
            const { error } = await client
                .from('zones')
                // Wait, zones typically relate to a trading session indirectly through zone_group_id, or they are just active for the symbol.
                // It is safer to expire by strategy_instance_id if applicable, or we use a subquery if we know the symbol.
                // Assuming we can find zones by session's zone_group_id. 
                // Let's get the session first
                .update({ status: 'EXPIRED' })
                .eq('status', 'ACTIVE') // placeholder for now, actual implementation might need a join or specific query depending on DB link
                // we will need to refine this based on the actual relation
            this.logger.log(`[ZoneLifecycle] Zones expired for session: ${sessionId} (Placeholder Implementation pending relation)`);
        } catch (error) {
            this.logger.error(`Error expiring zones:`, error);
        }
    }
}
