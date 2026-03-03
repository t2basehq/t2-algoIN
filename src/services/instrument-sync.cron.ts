import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SupabaseService } from './supabase.service.js';
import { InstrumentSyncService } from './instrument-sync.service.js';

export const INSTRUMENT_SYNC_CRON_SCHEDULE = '06 08 * * *';

@Injectable()
export class InstrumentSyncCron implements OnModuleInit {
    private readonly logger = new Logger(InstrumentSyncCron.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly instrumentSyncService: InstrumentSyncService,
    ) { }

    async onModuleInit() {
        this.logger.log('DEV OVERRIDE: Forcing CRON execution in 5 seconds to trace DB lock logs...');
        setTimeout(() => {
            this.handleDailyInstrumentSync();
        }, 5000);
    }

    /**
     * Runs daily at 08:00 AM IST to sync instrument options
     */
    @Cron(INSTRUMENT_SYNC_CRON_SCHEDULE, { timeZone: 'Asia/Kolkata' })
    async handleDailyInstrumentSync() {
        this.logger.log('Starting daily instrument sync cron job at 08:00 AM IST');

        try {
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
