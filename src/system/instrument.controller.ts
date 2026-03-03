/**
 * System Instruments API Controller v1
 */

import { Controller, Get, Logger, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InstrumentSyncService } from '../services/instrument-sync.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CacheTTL, SkipCache } from '../common/decorators/cache.decorator.js';

@ApiTags('System Instruments')
@Controller('api/v1/system/instruments')
export class InstrumentController {
    private readonly logger = new Logger(InstrumentController.name);

    constructor(
        private readonly instrumentSyncService: InstrumentSyncService,
        private readonly supabaseService: SupabaseService,
    ) { }

    /**
     * GET /api/v1/system/instruments/status
     * Monitoring Endpoint
     */
    @Get('status')
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
    @SkipCache()
    @ApiOperation({
        summary: 'Get Instrument Sync Status',
        description: 'Returns the sync status, active contracts count, and current expiry date.',
    })
    async getStatus() {
        try {
            const client = this.supabaseService.getClient();

            // Fetch last cron global macro sync log
            const { data: lastCronLog } = await client
                .from('instrument_sync_logs')
                .select('*')
                .order('started_at', { ascending: false })
                .limit(1)
                .single();

            // Fetch last granular log (mocking without symbol_id)
            const { data: lastGranularLog } = await client
                .from('instrument_sync_logs')
                .select('id')
                .order('started_at', { ascending: false })
                .limit(1)
                .single();

            // Fetch active contracts count
            const { count: activeContractsCount } = await client
                .from('option_contracts')
                .select('*', { count: 'exact', head: true })
                .eq('is_active', true);

            const isRunning = this.instrumentSyncService.isSyncCurrentlyRunning();

            return {
                running: isRunning,
                lastSync: lastCronLog?.started_at || null,
                currentSymbol: isRunning ? 'SYNCING' : 'NONE',
                totalSymbols: lastCronLog?.total_records_inserted || 0, // In success state this holds total processed
                processedSymbols: lastCronLog?.total_records_inserted || 0, // Same for now since history represents finalized count
                activeContractsCount: activeContractsCount || 0,
            };

        } catch (error: any) {
            this.logger.error(`Error fetching instrument status: ${error.message}`);
            return {
                running: this.instrumentSyncService.isSyncCurrentlyRunning(),
                lastSync: null,
                currentSymbol: 'ERROR',
                totalSymbols: 0,
                processedSymbols: 0,
                activeContractsCount: 0,
                error: error.message
            };
        }
    }

    /**
     * GET /api/v1/system/instruments/history
     * Sync History Endpoint
     */
    @Get('history')
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
    @SkipCache()
    @ApiOperation({
        summary: 'Get Instrument Sync History',
        description: 'Returns the last N sync logs.',
    })
    async getHistory(@Query('limit') limitStr?: string) {
        try {
            const limit = limitStr ? parseInt(limitStr, 10) : 20;
            const validLimit = isNaN(limit) || limit < 1 ? 20 : (limit > 100 ? 100 : limit);

            const client = this.supabaseService.getClient();

            const { data: logs, error } = await client
                .from('instrument_sync_logs')
                .select('*')
                .order('started_at', { ascending: false })
                .limit(validLimit);

            if (error) {
                throw new Error(error.message);
            }

            return logs || [];

        } catch (error: any) {
            this.logger.error(`Error fetching instrument history: ${error.message}`);
            return {
                error: error.message
            };
        }
    }
    @Get('debug-sync')
    @ApiOperation({
        summary: 'Force Trigger Global Instrument Sync (Unprotected)',
        description: 'Bypasses Supabase Auth strictly for testing',
    })
    async debugSync() {
        this.logger.log('Manually triggered debug sync!');
        return this.instrumentSyncService.syncAllActiveSymbols();
    }
}
