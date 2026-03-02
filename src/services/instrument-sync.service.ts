import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { MarketService } from './market.service.js';
import { SupabaseService } from './supabase.service.js';

@Injectable()
export class InstrumentSyncService {
    private readonly logger = new Logger(InstrumentSyncService.name);
    private isSyncRunning = false;
    private currentSymbol = 'NONE';
    private totalSymbols = 0;
    private processedSymbols = 0;

    constructor(
        private readonly marketService: MarketService,
        private readonly supabaseService: SupabaseService,
    ) { }

    /**
     * Executes a global sync process for all unique symbols associated with active strategies.
     * Sequentially calls syncOptionContracts with a forced 1000ms delay to respect Dhan API limits.
     */
    async syncAllActiveSymbols(): Promise<{ running: boolean, lastSync: string, currentSymbol: string, totalSymbols: number, processedSymbols: number }> {
        if (this.isSyncRunning) {
            this.logger.warn('Global sync is already running.');
            throw new HttpException('Global sync already in progress.', HttpStatus.CONFLICT);
        }

        const client = this.supabaseService.getAdminClient();
        if (!client) throw new Error("Supabase admin client not initialized.");
        this.isSyncRunning = true;
        
        this.totalSymbols = 0;
        this.processedSymbols = 0;
        this.currentSymbol = 'STARTING';
        const lastSync = new Date().toISOString();
        const startTime = Date.now();

        try {
            // STEP 1: Check Global Lock before starting macro flow
            const { data: globalLock, error: lockCheckError } = await client
                .from('instrument_sync_logs')
                .select('id')
                .eq('status', 'RUNNING')
                .maybeSingle();

            if (globalLock) {
                this.logger.warn('Global CRON sync is already marked as RUNNING in database.');
                throw new HttpException('Global CRON sync in progress (DB Lock).', HttpStatus.CONFLICT);
            }

            // Insert macro CRON log
            const { data: cronLog, error: logError } = await client
                .from('instrument_sync_logs')
                .insert({
                    status: 'RUNNING',
                    started_at: lastSync,
                    exchange_segment: 'NSE_FNO', // default fallback
                    triggered_by: 'CRON'
                })
                .select('id')
                .single();

            const macroLogId = cronLog?.id;
            
            // STEP 2: Fetch unique symbol IDs from active strategies
            const { data: symbolsData, error: symbolsError } = await client
                .from('strategy_symbols')
                .select('symbol_id, strategies!inner(is_active)')
                .eq('strategies.is_active', true);

            if (symbolsError) {
                this.logger.error(`Error querying active strategy symbols: ${symbolsError.message}`);
                throw new Error('Failed to fetch active strategy symbols.');
            }

            if (!symbolsData || symbolsData.length === 0) {
                this.logger.warn('No active symbols found. Aborting global sync.');
                // Update CRON log
                if (macroLogId) {
                    await client.from('instrument_sync_logs').update({ status: 'SUCCESS', completed_at: new Date().toISOString() }).eq('id', macroLogId);
                }
                return { running: false, lastSync, currentSymbol: 'NONE', totalSymbols: 0, processedSymbols: 0 };
            }

            const uniqueSymbolIds = [...new Set(symbolsData.map((s) => s.symbol_id))];
            this.totalSymbols = uniqueSymbolIds.length;
            this.logger.log(`Starting global cron sync for ${this.totalSymbols} unique active symbols.`);

            // STEP 3: Sequentially sync symbols
            for (const symbolId of uniqueSymbolIds) {
                this.currentSymbol = symbolId;
                this.logger.debug(`[CRON] Syncing symbol ${symbolId} (${this.processedSymbols + 1}/${this.totalSymbols})`);
                
                try {
                    // Pass true to bypass the memory lock since the macro itself holds it.
                    await this.syncSymbolWithLogging(null as any, symbolId, true);
                } catch (err: any) {
                    this.logger.error(`[CRON] Failed to sync symbol ${symbolId} inside loop. Skipping to next. Err: ${err.message}`);
                    // Continue with next instead of crashing entire cron loop
                }

                this.processedSymbols++;
                
                // 1000ms delay to prevent burst limit 429 errors from Dhan
                if (this.processedSymbols < this.totalSymbols) {
                    await new Promise(resolve => setTimeout(resolve, 1000));
                }
            }
            
            // Mark CRON success
            if (macroLogId) {
                 const durationMs = Date.now() - startTime;
                 await client.from('instrument_sync_logs').update({
                     status: 'SUCCESS', 
                     completed_at: new Date().toISOString(),
                     total_records_inserted: this.processedSymbols,
                     duration_ms: durationMs
                 }).eq('id', macroLogId);
            }

        } catch (error: any) {
             this.logger.error(`CRON Macro Sync failed catastrophically: ${error.message}`);
             // Try to rescue the locked CRON log
             try {
                const durationMs = Date.now() - startTime;
                await client.from('instrument_sync_logs')
                  .update({ status: 'FAILED', error_message: error.message, completed_at: new Date().toISOString(), duration_ms: durationMs })
                  .eq('status', 'RUNNING');
             } catch(e) {}
             
             throw error;
        } finally {
            this.isSyncRunning = false;
        }

        return {
            running: false,
            lastSync,
            currentSymbol: this.currentSymbol,
            totalSymbols: this.totalSymbols,
            processedSymbols: this.processedSymbols
        };
    }

    /**
     * Wrapper for syncOptionContracts with logging, duration measurement, and concurrency control.
     */
    async syncSymbolWithLogging(userId: string | null, symbolId: string, skipMemoryLock: boolean = false): Promise<{
        success: boolean;
        count: number;
        syncLogId?: string;
        duration: number;
    }> {
        if (!skipMemoryLock && this.isSyncRunning) {
            this.logger.warn(`Sync already in progress. Rejecting request for symbol ${symbolId}`);
            throw new HttpException('Sync already in progress', HttpStatus.CONFLICT);
        }

        this.isSyncRunning = true;
        const startTime = Date.now();
        let logId: string | undefined;

        try {
            const client = this.supabaseService.getAdminClient();
            if (!client) throw new Error("Supabase admin client not initialized.");

            // STEP 0 - Check for Database-Level Lock (Global)
            const { data: existingLog, error: checkError } = await client
                .from('instrument_sync_logs')
                .select('id')
                .eq('status', 'RUNNING')
                .maybeSingle();

            if (checkError) {
                this.logger.error(`Error checking for existing RUNNING sync log: ${checkError.message}`);
                // Proceed cautiously, but typically we want to fail safe or log. We'll proceed in case of transient DB read error.
            } else if (existingLog && !skipMemoryLock) {
                this.logger.warn(`Database lock active: Sync already RUNNING. Skipping.`);
                throw new HttpException('Sync already in progress (DB Lock)', HttpStatus.CONFLICT);
            }

            // STEP 1 - Insert RUNNING log (If macro log not handling it)
            if (!skipMemoryLock) {
                const { data: logInsertData, error: logInsertError } = await client
                    .from('instrument_sync_logs')
                    .insert({
                        status: 'RUNNING',
                        started_at: new Date().toISOString(),
                        exchange_segment: 'NSE_FNO',
                        triggered_by: userId ? 'MANUAL' : 'CRON'
                    })
                    .select('id')
                    .single();

                if (logInsertError) {
                    this.logger.error(`Failed to insert RUNNING instrument sync log: ${logInsertError.message}`);
                    // Proceed with sync even if log insert fails
                } else if (logInsertData) {
                    logId = logInsertData.id;
                }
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
                const client = this.supabaseService.getAdminClient();
                if (!client) throw new Error("Supabase admin client not initialized.");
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
            const client = this.supabaseService.getAdminClient();
            if (!client) throw new Error("Supabase admin client not initialized.");
            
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

    /**
     * Returns the memory-mapped progress of the current active background sync
     */
    getGlobalSyncProgress() {
        return {
            currentSymbol: this.currentSymbol,
            totalSymbols: this.totalSymbols,
            processedSymbols: this.processedSymbols
        };
    }
}
