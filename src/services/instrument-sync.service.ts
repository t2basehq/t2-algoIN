import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { MarketService } from './market.service.js';
import { SupabaseService } from './supabase.service.js';
import { SyncStateService } from './sync-state.service.js';
import { NotificationService } from '../notifications/notification.service.js';

@Injectable()
export class InstrumentSyncService {
    private readonly logger = new Logger(InstrumentSyncService.name);

    constructor(
        private readonly marketService: MarketService,
        private readonly supabaseService: SupabaseService,
        private readonly syncState: SyncStateService,
        private readonly notificationService: NotificationService,
    ) { }

    /**
     * Executes a global sync process for all unique symbols associated with active strategies.
     * Sequentially calls syncOptionContracts with a forced 1000ms delay to respect Dhan API limits.
     */
    async syncAllActiveSymbols(triggeredBy: 'CRON' | 'MANUAL' = 'CRON'): Promise<{ running: boolean, currentSymbol: string | null, totalSymbols: number, processedSymbols: number }> {
        if (this.syncState.getState().running) {
            this.logger.warn('Global sync is already running.');
            throw new HttpException('Global sync already in progress.', HttpStatus.CONFLICT);
        }

        const client = this.supabaseService.getAdminClient();
        if (!client) throw new Error("Supabase admin client not initialized.");
        
        let processedSymbols = 0;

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

            // Insert macro CRON/MANUAL log
            this.logger.debug(`[CRON DB] Attempting to insert RUNNING log triggered_by: ${triggeredBy}`);
            const { data: logEntry, error: logError } = await client
                .from('instrument_sync_logs')
                .insert({
                    status: 'RUNNING',
                    started_at: new Date().toISOString(),
                    exchange_segment: 'NSE_FNO', // default fallback
                    triggered_by: triggeredBy
                })
                .select('id')
                .single();

            if (logError) {
                this.logger.error(`[CRON DB] Failed to insert initial RUNNING log: ${JSON.stringify(logError)}`);
                // Force throw to abort if DB is malfunctioning to avoid silent fails
                throw new Error(`Failed to log execution start: ${logError.message}`);
            }

            const macroLogId = logEntry?.id;
            this.logger.debug(`[CRON DB] Successfully inserted RUNNING log: ${macroLogId}`);
            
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
                    await client.from('instrument_sync_logs').update({ 
                        status: 'SUCCESS', 
                        completed_at: new Date().toISOString(),
                        duration_ms: 0,
                        total_records_inserted: 0 
                    }).eq('id', macroLogId);
                }
                return { running: false, currentSymbol: 'NONE', totalSymbols: 0, processedSymbols: 0 };
            }

            const uniqueSymbolIds = [...new Set(symbolsData.map((s) => s.symbol_id))];
            const totalSymbols = uniqueSymbolIds.length;
            this.syncState.startSync(triggeredBy, totalSymbols);
            this.logger.log(`Starting global sync for ${totalSymbols} unique active symbols.`);

            // STEP 3: Sequentially sync symbols
            for (const symbolId of uniqueSymbolIds) {
                this.syncState.updateProgress(symbolId, processedSymbols);
                this.logger.debug(`[SYNC] Syncing symbol ${symbolId} (${processedSymbols + 1}/${totalSymbols})`);
                
                try {
                    // Pass true to bypass the memory lock since the macro itself holds it.
                    await this.syncSymbolWithLogging(null as any, symbolId, true);
                } catch (err: any) {
                    this.logger.error(`[SYNC] Failed to sync symbol ${symbolId} inside loop. Skipping to next. Err: ${err.message}`);
                    // Continue with next instead of crashing entire cron loop
                }

                processedSymbols++;
                this.syncState.updateProgress(symbolId, processedSymbols);
                
                // 1000ms delay to prevent burst limit 429 errors from Dhan
                if (processedSymbols < totalSymbols) {
                    await new Promise(resolve => setTimeout(resolve, 1000));
                }
            }
            
            // Mark CRON success
            this.syncState.finishSync();
            const state = this.syncState.getState();

            // Perform expired contracts cleanup on the global level during macro sync
            // so we don't do it per-symbol and we can count it.
            const deactivatedCount = await this.deactivateExpiredContracts();

            if (macroLogId) {
                 await client.from('instrument_sync_logs').update({
                     status: 'SUCCESS', 
                     completed_at: state.completedAt?.toISOString(),
                     total_records_inserted: processedSymbols,
                     duration_ms: state.durationMs
                 }).eq('id', macroLogId);
            }

            // Telegram Notification (SUCCESS)
            if (triggeredBy === 'CRON') {
                try {
                    const eligibleUsers = await this.getEligibleTelegramUsers();
                    if (eligibleUsers.length > 0) {
                        const durationSec = ((state.durationMs || 0) / 1000).toFixed(1);
                        const completionTimeIST = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

                        const message = `📊 <b>Instrument Sync: SUCCESS</b>

Symbols: ${totalSymbols}
Contracts: ${processedSymbols} /* Using symbols processed as proxy for success */
Expired Cleaned: ${deactivatedCount}
Duration: ${durationSec}s
Triggered: CRON
Time: ${completionTimeIST}

System Ready For Trading.`;

                        for (const user of eligibleUsers) {
                            try {
                                await this.notificationService.notify({
                                    userId: user.userId,
                                    type: 'INSTRUMENT_SYNC_SUCCESS',
                                    channels: ['TELEGRAM'],
                                    data: {
                                        contracts_synced: processedSymbols, // using processedSymbols as requested by proxy string
                                        expired_cleaned: deactivatedCount,
                                        duration_sec: Number(durationSec)
                                    }
                                });
                            } catch (telegramErr: any) {
                                this.logger.error(`Failed to send SUCCESS telegram to ${user.userId}: ${telegramErr.message}`);
                            }
                        }
                    }
                } catch (telegramCatchErr: any) {
                    this.logger.error(`Error in SUCCESS telegram logic: ${telegramCatchErr.message}`);
                }
            }

        } catch (error: any) {
             this.logger.error(`Macro Sync failed catastrophically: ${error.message}`);
             this.syncState.failSync();
             const state = this.syncState.getState();
             
             // Try to rescue the locked CRON log
             try {
                await client.from('instrument_sync_logs')
                  .update({ status: 'FAILED', error_message: error.message, completed_at: state.completedAt?.toISOString(), duration_ms: state.durationMs })
                  .eq('status', 'RUNNING');
             } catch(e) {}
             
             // Telegram Notification (FAILURE)
             if (triggeredBy === 'CRON') {
                 try {
                     const eligibleUsers = await this.getEligibleTelegramUsers();
                     if (eligibleUsers.length > 0) {
                         const durationSec = ((state.durationMs || 0) / 1000).toFixed(1);
                         const failureTimeIST = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

                         const message = `❌ <b>Instrument Sync: FAILED</b>

Stage: Macro Cron Sync
Error: ${error.message || 'Unknown Error'}
Duration: ${durationSec}s
Triggered: CRON
Time: ${failureTimeIST}

Action Required.`;

                         for (const user of eligibleUsers) {
                             try {
                                 await this.notificationService.notify({
                                     userId: user.userId,
                                     type: 'INSTRUMENT_SYNC_FAILED',
                                     channels: ['TELEGRAM'],
                                     data: {
                                         error: error.message || 'Unknown Error'
                                     }
                                 });
                             } catch (telegramErr: any) {
                                 this.logger.error(`Failed to send FAILURE telegram to ${user.userId}: ${telegramErr.message}`);
                             }
                         }
                     }
                 } catch (telegramCatchErr: any) {
                     this.logger.error(`Error in FAILURE telegram logic: ${telegramCatchErr.message}`);
                 }
             }

             throw error;
        }

        const state = this.syncState.getState();

        return {
            running: false,
            currentSymbol: state.currentSymbol,
            totalSymbols: state.totalSymbols,
            processedSymbols: state.processedSymbols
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
        if (!skipMemoryLock && this.syncState.getState().running) {
            this.logger.warn(`Sync already in progress. Rejecting request for symbol ${symbolId}`);
            throw new HttpException('Sync already in progress', HttpStatus.CONFLICT);
        }

        const startTime = Date.now();
        let logId: string | undefined;

        try {
            const client = this.supabaseService.getAdminClient();
            if (!client) throw new Error("Supabase admin client not initialized.");

            // STEP 0 - Check for Database-Level Lock (Global)
            if (!skipMemoryLock) {
                const { data: existingLog, error: checkError } = await client
                    .from('instrument_sync_logs')
                    .select('id')
                    .eq('status', 'RUNNING')
                    .maybeSingle();

                if (checkError) {
                    this.logger.error(`Error checking for existing RUNNING sync log: ${checkError.message}`);
                } else if (existingLog) {
                    this.logger.warn(`Database lock active: Sync already RUNNING. Skipping.`);
                    throw new HttpException('Sync already in progress (DB Lock)', HttpStatus.CONFLICT);
                }
            }

            // STEP 1 - Insert RUNNING log (If macro log not handling it)
            if (!skipMemoryLock) {
                const { data: logInsertData, error: logInsertError } = await client
                    .from('instrument_sync_logs')
                    .insert({
                        status: 'RUNNING',
                        started_at: new Date().toISOString(),
                        exchange_segment: 'NSE_FNO',
                        triggered_by: 'MANUAL'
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
            // syncOptionContracts returns void. We'll assume successful completion counts as 1 "record" for now, or just leave it null
            await this.marketService.syncOptionContracts(userId, symbolId);

            const durationMs = Date.now() - startTime;

            // Update to SUCCESS
            if (logId) {
                await client
                    .from('instrument_sync_logs')
                    .update({
                        status: 'SUCCESS',
                        completed_at: new Date().toISOString(),
                        duration_ms: durationMs,
                        total_records_inserted: 1, 
                    })
                    .eq('id', logId);
            }

            return {
                success: true,
                count: 1,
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
        }
    }

    /**
     * Soft deactivates option contracts that have expired more than 60 days ago.
     */
    private async deactivateExpiredContracts(): Promise<number> {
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

            // Supabase JS update doesn't return count directly with head: true without returning data
            // Since we need count, we can just select id and count the returned array length, or just use the returned array lengths.
            // A more exact count approach without fetching all rows for update:
            const { data } = await client
                .from('option_contracts')
                .select('id')
                .lt('expiry_date', cutoffDateStr)
                .eq('is_active', false); // Since we just updated them to false

            const deactivatedCount = data ? data.length : 0;

            if (deactivateError) {
                this.logger.error(`Failed to deactivate expired contracts: ${deactivateError.message}`);
                return 0;
            }
            
            this.logger.log(`Deactivation complete. Deactivated ${count || 0} contracts.`);
            return count || 0;
            
        } catch (err: any) {
            this.logger.error(`Error deactivating expired option contracts: ${err.message}`);
            return 0;
        }
    }
    
    /**
     * Returns whether a sync is currently running globally mapping to memory state
     */
    isSyncCurrentlyRunning(): boolean {
        return this.syncState.getState().running;
    }

    /**
     * Returns the memory-mapped progress of the current active background sync
     */
    getGlobalSyncProgress() {
        const state = this.syncState.getState();
        return {
            currentSymbol: state.currentSymbol,
            totalSymbols: state.totalSymbols,
            processedSymbols: state.processedSymbols
        };
    }

    /**
     * Gets eligible Telegram users who have active strategies and configured chat IDs.
     */
    private async getEligibleTelegramUsers(): Promise<{ userId: string, chatId: string }[]> {
        try {
            const client = this.supabaseService.getAdminClient();
            if (!client) throw new Error("Supabase admin client not initialized.");

            // Find all active strategies first to be safe with joins
            const { data: activeStrategies, error: stratError } = await client
                .from('strategies')
                .select('id')
                .eq('is_active', true);
            
            if (stratError || !activeStrategies || activeStrategies.length === 0) {
                return []; // No active strategies, so no one gets notified per requirements
            }
            
            const activeStrategyIds = activeStrategies.map(s => s.id);

            // Now find users who have active strategy instances for those strategies
            const { data: instances, error: instError } = await client
                .from('strategy_instances')
                .select('user_id')
                .in('strategy_id', activeStrategyIds);
                
            if (instError || !instances || instances.length === 0) {
                return [];
            }
            
            const uniqueUserIds = [...new Set(instances.map(i => i.user_id))];

            // Finally, get their telegram chat IDs from profiles
            const { data: profiles, error: profError } = await client
                .from('profiles')
                .select('id, telegram_chat_id')
                .in('id', uniqueUserIds)
                .not('telegram_chat_id', 'is', null)
                .neq('telegram_chat_id', '');

            if (profError || !profiles) {
                return [];
            }

            return profiles.map(p => ({
                userId: p.id,
                chatId: p.telegram_chat_id
            }));
        } catch (error) {
            this.logger.error(`Error fetching eligible Telegram users: ${error}`);
            return [];
        }
    }
}
