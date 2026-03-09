import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';

@Injectable()
export class ZoneValidityChecker {
    private readonly logger = new Logger(ZoneValidityChecker.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    /**
     * Ensures the zone is ACTIVE and the time restricts are respected.
     */
    async isZoneValid(zoneGroupId: string, strategyInstanceId: string): Promise<boolean> {
        const client = this.supabaseService.getAdminClient();
        if (!client) return false;

        try {
            // Check zone status
            const { data: zoneData, error: zoneError } = await client
                .from('zones')
                .select('status')
                .eq('zone_group_id', zoneGroupId)
                .limit(1)
                .single();

            if (zoneError || !zoneData) {
                this.logger.error(`Error fetching zone ${zoneGroupId}:`, zoneError);
                return false;
            }

            if (zoneData.status !== 'ACTIVE') {
                this.logger.warn(`Zone ${zoneGroupId} validity failed: NOT ACTIVE (Status: ${zoneData.status})`);
                return false;
            }

            // Check time limits against strategy instance
            const { data: stratData, error: stratError } = await client
                .from('strategy_instances')
                .select('morning_start_time, morning_end_time, afternoon_start_time, afternoon_end_time, ignore_time_rules, session_close_time')
                .eq('id', strategyInstanceId)
                .single();

            if (stratError || !stratData) {
                this.logger.error(`Error fetching strategy ${strategyInstanceId}:`, stratError);
                return false;
            }

            if (stratData.ignore_time_rules) {
                return true; // Valid regardless of time
            }

            const now = new Date();
            const currentHours = now.getHours();
            const currentMinutes = now.getMinutes();
            const currentTimeInt = currentHours * 100 + currentMinutes;

            const p = (timeStr: string) => parseInt(timeStr.replace(':', ''), 10);

            // Also check session closure (absolute max)
            const sessionClose = p(stratData.session_close_time);
            if (currentTimeInt >= sessionClose) {
                this.logger.warn(`Zone validity failed: Crossed session_close_time (${stratData.session_close_time})`);
                return false;
            }

            const mStart = p(stratData.morning_start_time);
            const mEnd = p(stratData.morning_end_time);
            const aStart = p(stratData.afternoon_start_time);
            const aEnd = p(stratData.afternoon_end_time);

            const isMorning = currentTimeInt >= mStart && currentTimeInt <= mEnd;
            const isAfternoon = currentTimeInt >= aStart && currentTimeInt <= aEnd;

            if (!isMorning && !isAfternoon) {
                this.logger.warn(`Zone validity failed: Current time ${currentTimeInt} is outside valid breakout windows.`);
                return false;
            }

            return true;
        } catch (error: any) {
            this.logger.error(`Error in isZoneValid for zone ${zoneGroupId}:`, error.stack);
            return false;
        }
    }
}
