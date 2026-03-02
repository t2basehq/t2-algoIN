/**
 * System Instruments API Controller v1
 */

import { Controller, Get, Logger, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InstrumentSyncService } from '../services/instrument-sync.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';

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
    @ApiOperation({
        summary: 'Get Instrument Sync Status',
        description: 'Returns the sync status, active contracts count, and current expiry date.',
    })
    async getStatus() {
        try {
            const client = this.supabaseService.getClient();

            // Fetch last sync log
            const { data: lastSync } = await client
                .from('instrument_sync_logs')
                .select('*')
                .order('started_at', { ascending: false })
                .limit(1)
                .single();

            // Fetch active contracts count
            const { count: activeContractsCount } = await client
                .from('option_contracts')
                .select('*', { count: 'exact', head: true })
                .eq('is_active', true);

            // Fetch current (max) expiry date for active contracts
            const { data: maxExpiryData } = await client
                .from('option_contracts')
                .select('expiry_date')
                .eq('is_active', true)
                .order('expiry_date', { ascending: false })
                .limit(1)
                .single();

            return {
                lastSync: lastSync || null,
                activeContractsCount: activeContractsCount || 0,
                currentExpiry: maxExpiryData?.expiry_date || null,
                running: this.instrumentSyncService.isSyncCurrentlyRunning()
            };

        } catch (error: any) {
            this.logger.error(`Error fetching instrument status: ${error.message}`);
            return {
                lastSync: null,
                activeContractsCount: 0,
                currentExpiry: null,
                running: this.instrumentSyncService.isSyncCurrentlyRunning(),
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
}
