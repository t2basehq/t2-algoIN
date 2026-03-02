import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { MarketService } from './market.service.js';
import { SupabaseService } from './supabase.service.js';

@Injectable()
export class InstrumentSyncService {
    private readonly logger = new Logger(InstrumentSyncService.name);
    private isSyncRunning = false;

    constructor(
        private readonly marketService: MarketService,
        private readonly supabaseService: SupabaseService,
    ) { }

    /**
     * Wrapper for syncOptionContracts with logging, duration measurement, and concurrency control.
     */
    async syncSymbolWithLogging(userId: string, symbolId: string): Promise<{
        success: boolean;
        count: number;
        syncLogId?: string;
        duration: number;
    }> {
        if (this.isSyncRunning) {
            this.logger.warn(`Sync already in progress. Rejecting request for symbol ${symbolId}`);
            throw new HttpException('Sync already in progress', HttpStatus.CONFLICT);
        }

        this.isSyncRunning = true;
        const startTime = Date.now();
        let logId: string | undefined;

        try {
            const client = this.supabaseService.getClient();

            // STEP 0 - Check for Database-Level Lock
            const { data: existingLog, error: checkError } = await client
                .from('instrument_sync_logs')
                .select('id')
                .eq('symbol_id', symbolId)
                .eq('status', 'RUNNING')
                .maybeSingle();

            if (checkError) {
                this.logger.error(`Error checking for existing RUNNING sync log: ${checkError.message}`);
                // Proceed cautiously, but typically we want to fail safe or log. We'll proceed in case of transient DB read error.
            } else if (existingLog) {
                this.logger.warn(`Database lock active: Sync already RUNNING for symbol ${symbolId}. Skipping.`);
                throw new HttpException('Sync already in progress (DB Lock)', HttpStatus.CONFLICT);
            }

            // STEP 1 - Insert RUNNING log
            const { data: logInsertData, error: logInsertError } = await client
                .from('instrument_sync_logs')
                .insert({
                    status: 'RUNNING',
                    started_at: new Date().toISOString(),
                    exchange_segment: 'NSE_FNO',
                    symbol_id: symbolId,
                })
                .select('id')
                .single();

            if (logInsertError) {
                this.logger.error(`Failed to insert RUNNING instrument sync log: ${logInsertError.message}`);
                // Proceed with sync even if log insert fails
            } else if (logInsertData) {
                logId = logInsertData.id;
            }

            // STEP 2 - Call actual sync method
            this.logger.log(`Starting option contracts sync for symbol ${symbolId}`);
            const result = await this.marketService.syncOptionContracts(userId, symbolId);
            
            // STEP 5 - Soft deactivate expired contracts (>= 60 days old)
            await this.deactivateExpiredContracts();

            const durationMs = Date.now() - startTime;

            // Update to SUCCESS
            if (logId) {
                await client
                    .from('instrument_sync_logs')
                    .update({
                        status: 'SUCCESS',
                        completed_at: new Date().toISOString(),
                        duration_ms: durationMs,
                        total_records_inserted: result.count, // Mapping to total for now
                    })
                    .eq('id', logId);
            }

            return {
                success: result.success,
                count: result.count,
                syncLogId: logId,
                duration: durationMs,
            };

        } catch (error: any) {
            const durationMs = Date.now() - startTime;
            this.logger.error(`Failed to sync option contracts for symbol ${symbolId}: ${error.message}`);

            // Update to FAILED
            if (logId) {
                const client = this.supabaseService.getClient();
                await client
                    .from('instrument_sync_logs')
                    .update({
                        status: 'FAILED',
                        error_message: error.message,
                        completed_at: new Date().toISOString(),
                        duration_ms: durationMs,
                    })
                    .eq('id', logId);
            }

            throw new HttpException(
                error.message || 'Failed to sync option contracts',
                error.status || HttpStatus.INTERNAL_SERVER_ERROR
            );
        } finally {
            this.isSyncRunning = false;
        }
    }

    /**
     * Soft deactivates option contracts that have expired more than 60 days ago.
     */
    private async deactivateExpiredContracts(): Promise<void> {
        try {
            const client = this.supabaseService.getClient();
            
            // Calculate 60 days exactly in Postgres via raw SQL is ideal, 
            // but we can compute the date here and pass it
            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - 60);
            
            // Format YYYY-MM-DD
            const cutoffDateStr = cutoffDate.toISOString().split('T')[0];

            this.logger.debug(`Soft deactivating contracts older than ${cutoffDateStr}`);

            // UPDATE option_contracts SET is_active = false WHERE expiry_date < CURRENT_DATE - INTERVAL '60 days';
            const { error: deactivateError, count } = await client
                .from('option_contracts')
                .update({ is_active: false })
                .lt('expiry_date', cutoffDateStr)
                .eq('is_active', true); // Only update those currently active

            if (deactivateError) {
                this.logger.error(`Failed to deactivate expired contracts: ${deactivateError.message}`);
                return;
            }
            
            this.logger.log(`Deactivation complete.`);
            
        } catch (err: any) {
            this.logger.error(`Error deactivating expired option contracts: ${err.message}`);
        }
    }
    
    /**
     * Returns whether a sync is currently running globally mapping to memory state
     */
    isSyncCurrentlyRunning(): boolean {
        return this.isSyncRunning;
    }
}
