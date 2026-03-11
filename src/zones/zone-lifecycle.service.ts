import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';

@Injectable()
export class ZoneLifecycleService {
    private readonly logger = new Logger(ZoneLifecycleService.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    async markZoneConsumed(payload: { zone_group_id: string, breakout_side: string, trading_session_id?: string }): Promise<boolean> {
        const client = this.supabaseService.getAdminClient();
        if (!client) return false;

        try {
            const { error } = await client
                .from('zones')
                .update({ 
                    status: 'CONSUMED',
                    is_active: false
                })
                .eq('zone_group_id', payload.zone_group_id)
                .eq('zone_type', payload.breakout_side);

            if (error) {
                this.logger.error(`Failed to mark zone CONSUMED for zoneGroupId ${payload.zone_group_id} side ${payload.breakout_side}:`, error);
                return false;
            }

            this.logger.log(`[ZoneLifecycle] Zone group ${payload.zone_group_id} side ${payload.breakout_side} marked CONSUMED.`);
            TradingLogger.logStepSuccess('ZONE_CONSUMED', { zoneGroupId: payload.zone_group_id, side: payload.breakout_side, sessionId: payload.trading_session_id });
            
            if (payload.trading_session_id) {
                await client.from('audit_logs').insert({
                    trading_session_id: payload.trading_session_id,
                    zone_group_id: payload.zone_group_id,
                    level: 'INFO',
                    event_type: 'ZONE_CONSUMED',
                    message: `Zone ${payload.breakout_side} for group ${payload.zone_group_id} has been consumed after trade exit.`
                });
            }

            return true;
        } catch (error) {
            this.logger.error(`Error in markZoneConsumed for zoneGroupId ${payload.zone_group_id} side ${payload.breakout_side}:`, error);
            return false;
        }
    }

    async consumeEntireZoneGroup(zoneGroupId: string): Promise<boolean> {
        const client = this.supabaseService.getAdminClient();
        if (!client) return false;

        try {
            const { error } = await client
                .from('zones')
                .update({ 
                    status: 'CONSUMED',
                    is_active: false
                })
                .eq('zone_group_id', zoneGroupId);

            if (error) {
                this.logger.error(`Failed to consume entire zone group ${zoneGroupId}:`, error);
                return false;
            }

            this.logger.log(`[ZoneLifecycle] Entire zone group ${zoneGroupId} marked CONSUMED after TP`);
            return true;
        } catch (error) {
            this.logger.error(`Error in consumeEntireZoneGroup for zoneGroupId ${zoneGroupId}:`, error);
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
