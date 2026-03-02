import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SupabaseService } from './supabase.service.js';
import { InstrumentSyncService } from './instrument-sync.service.js';

export const INSTRUMENT_SYNC_CRON_SCHEDULE = '05 16 * * *';

@Injectable()
export class InstrumentSyncCron {
    private readonly logger = new Logger(InstrumentSyncCron.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly instrumentSyncService: InstrumentSyncService,
    ) { }

    /**
     * Runs daily at 08:00 AM IST to sync instrument options
     */
    @Cron(INSTRUMENT_SYNC_CRON_SCHEDULE, { timeZone: 'Asia/Kolkata' })
    async handleDailyInstrumentSync() {
        this.logger.log('Starting daily instrument sync cron job at 08:00 AM IST');

        try {
            // STEP 1: Execute the macro global sync
            // The DhanAuthService and MarketService integration transparently handles token generation,
            // valid token retrival and DB locking inside syncAllActiveSymbols.
            const result = await this.instrumentSyncService.syncAllActiveSymbols();
            
            this.logger.log(`Daily instrument sync cron job completed. 
              Running: ${result.running}. 
              Total Symbols: ${result.totalSymbols}. 
              Processed: ${result.processedSymbols}.`);

        } catch (error: any) {
             this.logger.error(`Critical error in daily instrument sync cron: ${error.message}`);
        }
    }
}
