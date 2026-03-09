import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';

@Injectable()
export class BreakoutLockManager {
    private readonly logger = new Logger(BreakoutLockManager.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    /**
     * Attempts to lock a zone group to prevent duplicate breakouts.
     * @returns boolean True if lock was acquired, False if already locked or error.
     */
    async acquireLock(zoneGroupId: string): Promise<boolean> {
        const client = this.supabaseService.getAdminClient();
        if (!client) {
            this.logger.error('Database client not available for lock acquisition');
            return false;
        }

        try {
            // Read first to minimize write contention if already locked
            const { data: zoneData } = await client
                .from('v_zones') // Or 'zones' if v_zones is read-only
                .select('zone_locked')
                .eq('zone_group_id', zoneGroupId)
                .limit(1)
                .single();

            if (zoneData?.zone_locked) {
                this.logger.warn(`Zone Group ${zoneGroupId} is already locked.`);
                return false;
            }

            // In Supabase (PostgreSQL), realistically we'd do an atomic UPDATE WHERE zone_locked = false 
            // but we might not be able to rely on v_zones if it's a view. 
            // Let's assume updating 'zones' is the correct table for write operations.
            const { data, error } = await client
                .from('zones')
                .update({ zone_locked: true })
                .eq('zone_group_id', zoneGroupId)
                .eq('zone_locked', false)
                .select('id');

            if (error || !data || data.length === 0) {
                this.logger.warn(`Failed to acquire lock for zone group ${zoneGroupId}. Possibly picked up by another process.`);
                return false;
            }

            this.logger.log(`Lock acquired for zone group ${zoneGroupId}`);
            return true;
        } catch (error: any) {
            this.logger.error(`Error acquiring lock for zone group ${zoneGroupId}`, error.stack);
            return false;
        }
    }

    /**
     * Releases the lock on a zone group (e.g. after tradeoff or failure to enter trade)
     */
    async releaseLock(zoneGroupId: string): Promise<void> {
        const client = this.supabaseService.getAdminClient();
        if (!client) return;

        try {
            const { error } = await client
                .from('zones')
                .update({ zone_locked: false })
                .eq('zone_group_id', zoneGroupId);

            if (error) {
                this.logger.error(`Error releasing lock for zone group ${zoneGroupId}: ${error.message}`);
            } else {
                this.logger.log(`Lock released for zone group ${zoneGroupId}`);
            }
        } catch (error: any) {
            this.logger.error(`Failed to release lock for zone group ${zoneGroupId}`, error.stack);
        }
    }
}
