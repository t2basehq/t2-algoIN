import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SupabaseService } from './supabase.service.js';
import { InstrumentSyncService } from './instrument-sync.service.js';

export const INSTRUMENT_SYNC_CRON_SCHEDULE = '25 10 * * *';

@Injectable()
export class InstrumentSyncCron implements OnModuleInit {
    private readonly logger = new Logger(InstrumentSyncCron.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly instrumentSyncService: InstrumentSyncService,
    ) { }

    async onModuleInit() {
        // Cron automatically scheduled via @Cron decorator
    }

    /**
     * Runs daily at 08:00 AM IST to sync instrument options
     */
    @Cron(INSTRUMENT_SYNC_CRON_SCHEDULE, { timeZone: 'Asia/Kolkata' })
    async handleDailyInstrumentSync() {
        this.logger.log('Starting daily instrument sync cron job at 08:00 AM IST');

        try {
            // STEP 0: Deactivate expired option contracts
            const tzDate = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
            const todayDate = new Date(tzDate);
            const today = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;
            
            this.logger.log(`Deactivating expired option contracts before ${today}`);
            const { error: deactivateError } = await this.supabaseService.getAdminClient()
                .from('option_contracts')
                .update({ is_active: false })
                .lt('expiry_date', today);

            if (deactivateError) {
                this.logger.error(`Failed to deactivate expired option contracts: ${deactivateError.message}`);
            } else {
                this.logger.log('Successfully deactivated expired option contracts.');
            }

            // STEP 1: Execute the macro global sync
            // The DhanAuthService and MarketService integration transparently handles token generation,
            // Valid token retrieval and DB locking are inside syncAllActiveSymbols.
            await this.instrumentSyncService.syncAllActiveSymbols('CRON');
            this.logger.log('Daily instrument sync cron job finished executing macro loop.');

        } catch (error: any) {
             this.logger.error(`Critical error in daily instrument sync cron: ${error.message}`);
        }
    }
}
