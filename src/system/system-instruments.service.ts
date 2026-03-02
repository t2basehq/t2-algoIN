import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { InstrumentSyncService } from '../services/instrument-sync.service.js';
import { INSTRUMENT_SYNC_CRON_SCHEDULE } from '../services/instrument-sync.cron.js';

@Injectable()
export class SystemInstrumentsService {
    private readonly logger = new Logger(SystemInstrumentsService.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly instrumentSyncService: InstrumentSyncService,
    ) {}

    /**
     * Trigger a background sync of all active symbols manually
     */
    async triggerSync() {
        try {
            this.logger.log('Manually triggering global instrument sync via UI');
            // Execute asynchronously without blocking the API response
            this.instrumentSyncService.syncAllActiveSymbols()
                .catch(err => this.logger.error(`Manual sync failed in background: ${err.message}`));
            
            return {
                success: true,
                message: 'Global sync triggered successfully'
            };
        } catch (error: any) {
            this.logger.error(`Failed to trigger sync: ${error.message}`);
            throw new HttpException('Failed to start sync', HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * Get real-time status of instrument sync including running stats and last completed log
     */
    async getStatus() {
        const adminClient = this.supabaseService.getAdminClient();
        if (!adminClient) throw new HttpException('Admin Client unavailable', HttpStatus.INTERNAL_SERVER_ERROR);

        // Fetch DB log state
        const { data: latestLog, error } = await adminClient
            .from('instrument_sync_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (error) {
            this.logger.error(`Error fetching instrument sync log: ${error.message}`);
        }

        // Memory State
        const isRunning = this.instrumentSyncService.isSyncCurrentlyRunning();
        const progress = isRunning ? this.instrumentSyncService.getGlobalSyncProgress() : null;

        // Parse Cron expression to a readable string (e.g. "52 12 * * *" -> "12:52 PM IST (Daily)")
        const cronParts = INSTRUMENT_SYNC_CRON_SCHEDULE.split(' ');
        let formattedCron = 'Scheduled (Daily)';
        if (cronParts.length === 5) {
            const minute = cronParts[0];
            const hour = parseInt(cronParts[1], 10);
            const ampm = hour >= 12 ? 'PM' : 'AM';
            const formattedHour = hour % 12 || 12;
            const formattedHourStr = formattedHour.toString().padStart(2, '0');
            const formattedMinute = minute.padStart(2, '0');
            formattedCron = `${formattedHourStr}:${formattedMinute} ${ampm} IST (Daily)`;
        }

        return {
            running: isRunning || (latestLog?.status === 'RUNNING'),
            triggeredBy: latestLog?.triggered_by || 'CRON',
            nextCronRun: formattedCron,
            startedAt: isRunning ? latestLog?.started_at || null : null,
            currentSymbol: progress?.currentSymbol || null,
            progress: progress ? {
                processedSymbols: progress.processedSymbols,
                totalSymbols: progress.totalSymbols
            } : null,
            lastSync: latestLog ? {
                status: latestLog.status,
                completedAt: latestLog.completed_at,
                durationMs: latestLog.duration_ms,
                recordsFetched: latestLog.total_records_inserted || 0,
                recordsInserted: latestLog.total_records_inserted || 0,
                recordsUpdated: 0,
                triggeredBy: latestLog.triggered_by || 'CRON'
            } : null
        };
    }

    /**
     * Get aggregate statistics on currently tracked symbols and contracts
     */
    async getSummary() {
        const adminClient = this.supabaseService.getAdminClient();
        if (!adminClient) throw new HttpException('Admin Client unavailable', HttpStatus.INTERNAL_SERVER_ERROR);

        try {
            // Count active
            const { count: totalActiveContracts, error: errActive } = await adminClient
                .from('option_contracts')
                .select('*', { count: 'exact', head: true })
                .eq('is_active', true);

            // Count inactive
            const { count: inactiveContracts, error: errInactive } = await adminClient
                .from('option_contracts')
                .select('*', { count: 'exact', head: true })
                .eq('is_active', false);

            if (errActive || errInactive) {
                this.logger.error('Error fetching summaries');
            }

            // Expiries Limits processing
            const { data: latestDateData } = await adminClient
                .from('option_contracts')
                .select('expiry_date')
                .order('expiry_date', { ascending: false })
                .limit(1)
                .maybeSingle();

            const today = new Date().toISOString().split('T')[0];
            const { data: closestDateData } = await adminClient
                .from('option_contracts')
                .select('expiry_date')
                .gte('expiry_date', today)
                .order('expiry_date', { ascending: true })
                .limit(1)
                .maybeSingle();

            // Tracked Symbols Check & Active Expiries Aggregation
            // Must paginate to bypass 1000 row PostgREST limit for 12k+ Option Contracts.
            let allActiveContracts: any[] = [];
            let hasMore = true;
            let page = 0;
            const PAGE_SIZE = 1000;
            while(hasMore) {
                const { data, error } = await adminClient
                    .from('option_contracts')
                    .select('symbol_name, expiry_date, option_type')
                    .eq('is_active', true)
                    .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
                
                if (error || !data || data.length === 0) {
                    hasMore = false;
                } else {
                    allActiveContracts.push(...data);
                    if (data.length < PAGE_SIZE) hasMore = false;
                    else page++;
                }
            }

            let uniqueSymbols: string[] = [];
            let expiriesList: any[] = [];
            
            if (allActiveContracts.length > 0) {
               uniqueSymbols = [...new Set(allActiveContracts.map(s => s.symbol_name).filter(Boolean))];
               
               const groupedMap = new Map<string, any>();
               allActiveContracts.forEach(row => {
                    const key = `${row.symbol_name}_${row.expiry_date}`;
                    if (!groupedMap.has(key)) {
                        groupedMap.set(key, {
                           symbol: row.symbol_name,
                           expiry: row.expiry_date,
                           ceCount: 0,
                           peCount: 0,
                           total: 0
                        });
                    }
                    const entry = groupedMap.get(key);
                    if (row.option_type === 'CE') entry.ceCount++;
                    if (row.option_type === 'PE') entry.peCount++;
                    entry.total++;
               });
               expiriesList = Array.from(groupedMap.values());
               expiriesList.sort((a, b) => a.expiry.localeCompare(b.expiry));
            }

            // Parse Cron expression to a readable string (e.g. "52 12 * * *" -> "12:52 PM IST (Daily)")
            const cronParts = INSTRUMENT_SYNC_CRON_SCHEDULE.split(' ');
            let formattedCron = 'Scheduled (Daily)';
            if (cronParts.length === 5) {
                const minute = cronParts[0];
                const hour = parseInt(cronParts[1], 10);
                const ampm = hour >= 12 ? 'PM' : 'AM';
                const formattedHour = hour % 12 || 12;
                const formattedHourStr = formattedHour.toString().padStart(2, '0');
                const formattedMinute = minute.padStart(2, '0');
                formattedCron = `${formattedHourStr}:${formattedMinute} ${ampm} IST (Daily)`;
            }

            return {
                totalActiveContracts: totalActiveContracts || 0,
                inactiveContracts: inactiveContracts || 0,
                symbols: uniqueSymbols,
                currentWeeklyExpiry: closestDateData?.expiry_date || null,
                maxExpiryInDB: latestDateData?.expiry_date || null,
                nextCronRun: formattedCron,
                expiries: expiriesList
            };
        } catch (error: any) {
            this.logger.error(`Exception calculating summaries: ${error.message}`);
            throw new HttpException('Failed to calculate summary.', HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * Group option expiries into active/inactive stats
     */
    async getExpiries(symbolFilter?: string) {
        const adminClient = this.supabaseService.getAdminClient();
        if (!adminClient) throw new HttpException('Admin Client unavailable', HttpStatus.INTERNAL_SERVER_ERROR);

        try {
            // We use PostgREST raw select syntax to avoid creating a new RPC function, 
            // since PostgREST natively doesn't do GROUP BY without RPC. We will pull down the data
            // filtered to active to group it in memory if the payload is not enormous.
            // To ensure performance on huge DBs, an RPC is typically better, but for these APIs
            // filtering actively requested symbols works. Note that `option_contracts` is indexed.

            let query = adminClient
                .from('option_contracts')
                .select('symbol_name, expiry_date, option_type')
                .eq('is_active', true);

            if (symbolFilter) {
               query = query.eq('symbol_name', symbolFilter);     
            }

            const { data, error } = await query;

            if (error) {
                this.logger.error(`Error fetching expiries: ${error.message}`);
                throw new Error('Failed to fetch expiries');
            }

            // In-Memory grouping.
            const groupedMap = new Map<string, any>();

            (data || []).forEach(row => {
                const key = `${row.symbol_name}_${row.expiry_date}`;
                if (!groupedMap.has(key)) {
                    groupedMap.set(key, {
                       symbol: row.symbol_name,
                       expiry: row.expiry_date,
                       ceCount: 0,
                       peCount: 0,
                       total: 0
                    });
                }
                const entry = groupedMap.get(key);
                if (row.option_type === 'CE') entry.ceCount++;
                if (row.option_type === 'PE') entry.peCount++;
                entry.total++;
            });

            const result = Array.from(groupedMap.values());
            // Order by expiry date
            result.sort((a, b) => a.expiry.localeCompare(b.expiry));

            return result;
        } catch (error: any) {
            this.logger.error(`Exception rendering grouped expiries: ${error.message}`);
            throw new HttpException('Failed to group expiries.', HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * Returns history logs of Syncing operations
     */
    async getHistory(limit: number = 20) {
        const adminClient = this.supabaseService.getAdminClient();
        if (!adminClient) throw new HttpException('Admin Client unavailable', HttpStatus.INTERNAL_SERVER_ERROR);

        const { data, error } = await adminClient
            .from('instrument_sync_logs')
            .select(`
                status,
                started_at,
                completed_at,
                duration_ms,
                total_records_inserted,
                triggered_by,
                error_message
            `)
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) {
            this.logger.error(`Failed to load sync history: ${error.message}`);
            throw new HttpException('Could not fetch sync history', HttpStatus.INTERNAL_SERVER_ERROR);
        }

        return (data || []).map(row => ({
            startedAt: row.started_at,
            completedAt: row.completed_at,
            status: row.status,
            recordsFetched: row.total_records_inserted || 0,
            recordsInserted: row.total_records_inserted || 0,
            recordsUpdated: 0,
            durationMs: row.duration_ms,
            triggeredBy: row.triggered_by || 'CRON',
            errorMessage: row.error_message
        }));
    }
}
