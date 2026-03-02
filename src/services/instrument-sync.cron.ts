import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SupabaseService } from './supabase.service.js';
import { InstrumentSyncService } from './instrument-sync.service.js';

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
    @Cron('0 8 * * *', { timeZone: 'Asia/Kolkata' })
    async handleDailyInstrumentSync() {
        this.logger.log('Starting daily instrument sync cron job at 08:00 AM IST');

        try {
            const client = this.supabaseService.getClient();

            // Fetch distinct symbols from active strategies instead of trading_sessions to ensure sync runs
            // regardless of whether any user has an active session at 8 AM.
            const { data: activeStrategySymbols, error } = await client
                .from('strategy_symbols')
                // A join might be more robust here, but typically we want symbols of *any* strategy
                // that is active. Let's filter by the strategy's is_active.
                // Supabase Join syntax: strategy_symbols(symbol_id, strategies!inner(is_active))
                .select(`
                    symbol_id,
                    strategies!inner(is_active)
                `)
                .eq('strategies.is_active', true);

            if (error) {
                this.logger.error(`Failed to fetch active strategy symbols: ${error.message}`);
                return;
            }

            if (!activeStrategySymbols || activeStrategySymbols.length === 0) {
                this.logger.log('No active strategies found. Skipping instrument sync.');
                return;
            }

            // Get unique symbol IDs explicitly
            const uniqueSymbolIds = [...new Set(activeStrategySymbols.map((s: any) => s.symbol_id))];
            this.logger.log(`Found ${uniqueSymbolIds.length} unique symbols from active strategies to sync.`);

            // System cron uses no user context. The market service will lookup the system token.
            const syncUserId = null;

            // Execute sequentially to avoid rate limits and parallel running issues
            for (const symbolId of uniqueSymbolIds) {
                try {
                    this.logger.log(`Cron: Syncing symbol ${symbolId}`);
                    // Pass null for userId, which will trigger system token usage in the service layer
                    await this.instrumentSyncService.syncSymbolWithLogging(syncUserId as any, symbolId);
                } catch (syncError: any) {
                    this.logger.error(`Cron: Failed to sync symbol ${symbolId} - ${syncError.message}`);
                    // Continue with next symbol
                }
                
                // Add a small delay between symbol syncs just in case
                await new Promise(resolve => setTimeout(resolve, 1000));
            }

            this.logger.log('Daily instrument sync cron job completed.');

        } catch (error: any) {
            this.logger.error(`Critical error in daily instrument sync cron: ${error.message}`);
        }
    }
}
