import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from './supabase.service.js';
import { dhanFetch } from '../utils/rate-limiter.js';
import { config } from '../config/config.js';
import { Candle } from '../common/types/database.types.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SessionEvents, CandlesSyncedEvent } from '../sessions/session.events.js';
import { TradingLogger } from '../common/logger/trading.logger.js';

@Injectable()
export class DhanSyncService {
    private readonly logger = new Logger(DhanSyncService.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly eventEmitter: EventEmitter2,
    ) { }

    /**
     * Polls Dhan Historical API for exact symbol linked to active trading sessions.
     * Triggered every 5 minutes by SyncCron.
     */
    async fetchRecentCandles() {
        this.logger.log('Starting scheduled 5-minute candle synchronization...');

        // Verify database is connected
        if (!this.supabaseService.isDatabaseConnected()) {
            this.logger.warn('Database not connected. Skipping sync.');
            return;
        }

        // 1. Get all active trading sessions
        const client = this.supabaseService.getServiceRoleClient();
        if (!client) {
            this.logger.error('No service role client available for sync');
            return;
        }

        const { data: activeSessions, error: sessionError } = await client
            .from('trading_sessions')
            .select('*')
            .eq('status', 'ACTIVE');

        if (sessionError) {
            this.logger.error('Failed to fetch active trading sessions:', sessionError.message);
            return;
        }

        if (!activeSessions || activeSessions.length === 0) {
            this.logger.log('No active trading sessions. Skipping sync.');
            return;
        }

        this.logger.log(`Found ${activeSessions.length} active sessions to sync.`);

        // 2. Determine the time bounds for the last 3 candles (15 mins worth of data is safe)
        // Dhan historically accepts strings formatted in IST
        const now = new Date();
        const past = new Date(now.getTime() - 20 * 60 * 1000); // Look back 20 mins to be safe

        const formatDate = (date: Date) => {
            const formatter = new Intl.DateTimeFormat('en-GB', {
                timeZone: 'Asia/Kolkata',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false
            });

            const parts = formatter.formatToParts(date);
            const partMap: Record<string, string> = {};
            parts.forEach(p => partMap[p.type] = p.value);

            return `${partMap.year}-${partMap.month}-${partMap.day} ${partMap.hour}:${partMap.minute}:${partMap.second}`;
        };

        const fromDate = formatDate(past);
        const toDate = formatDate(now);

        // Track processed user/symbol combos to avoid redundant fetches if multiple sessions share them
        const processedSet = new Set<string>();

        // 3. Loop through sessions and fetch sync data for each
        for (const session of activeSessions) {
            const { user_id, symbol_id, id: sessionId } = session;
            const uniqueKey = `${user_id}-${symbol_id}`;

            if (processedSet.has(uniqueKey)) continue;
            processedSet.add(uniqueKey);

            try {
                // Get the symbol details
                const symbolData = await this.supabaseService.getSymbolDataBySessionId(sessionId);
                if (!symbolData) {
                    this.logger.warn(`Could not find symbol data for session ${sessionId}`);
                    continue;
                }

                const { security_id, exchange_segment, instrument } = symbolData;

                // Get the user's Profile for the access token
                const profile = await this.supabaseService.getProfile(user_id);
                if (!profile || !profile.dhan_access_token) {
                    this.logger.warn(`No Dhan access token found for user ${user_id} (Session ${sessionId})`);
                    continue;
                }

                const requestBody: any = {
                    securityId: security_id,
                    exchangeSegment: exchange_segment,
                    instrument: instrument || (exchange_segment === 'NSE_INDEX' ? 'INDEX' : 'EQUITY'),
                    interval: '5',
                    fromDate: fromDate,
                    toDate: toDate,
                };

                // Dhan strictly rejects the `oi` parameter for non-FNO segments (DH-905 Input_Exception)
                if (exchange_segment === 'NSE_FNO') {
                    requestBody.oi = false;
                }

                const apiUrl = `${config.dhan.baseUrl}/v2/charts/intraday`;
                const response = await dhanFetch(apiUrl, {
                    method: 'POST',
                    headers: {
                        'Accept': 'application/json',
                        'Content-Type': 'application/json',
                        'access-token': profile.dhan_access_token,
                    },
                    body: JSON.stringify(requestBody),
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    this.logger.error(`Dhan API error syncing ${symbol_id}: ${response.status} - ${errorText}`);
                    continue;
                }

                const responseData = (await response.json()) as any;

                if (!responseData.open || !responseData.timestamp) {
                    this.logger.warn(`Dhan API returned empty/invalid data for ${symbol_id}`);
                    continue;
                }

                // 4. Parse candles and discard partial (current interval) candles
                const { open, high, low, close, timestamp: responseTimestamps } = responseData;
                const candles: Candle[] = [];

                // Determine the start time of the current 5-minute interval
                const currentIntervalStart = new Date(now);
                const minutes = currentIntervalStart.getMinutes();
                const remainder = minutes % 5;
                currentIntervalStart.setMinutes(minutes - remainder, 0, 0);
                const currentIntervalMs = currentIntervalStart.getTime();

                // Process exactly the last 3 candles from the response
                // Start from the end, find closed candles, take at most 3
                let processedCount = 0;
                for (let i = open.length - 1; i >= 0 && processedCount < 3; i--) {
                    const candleMs = responseTimestamps[i] * 1000;

                    // Critical: Discard the candle if its timestamp is >= current interval start
                    if (candleMs >= currentIntervalMs) {
                        this.logger.debug(`Discarding partial candle for ${symbol_id} at timestamp ${new Date(candleMs).toISOString()}`);
                        continue;
                    }

                    // Align the session start time to the NEXT 5-minute interval boundary
                    const sessionStartDate = new Date(session.started_at);
                    const sessionMinutes = sessionStartDate.getMinutes();
                    const sessionRemainder = sessionMinutes % 5;
                    if (sessionRemainder !== 0 || sessionStartDate.getSeconds() > 0 || sessionStartDate.getMilliseconds() > 0) {
                        sessionStartDate.setMinutes(sessionMinutes + (5 - sessionRemainder), 0, 0);
                    }
                    const alignedStartTimeMs = sessionStartDate.getTime();

                    // Discard the candle if it's from BEFORE the session started
                    if (candleMs < alignedStartTimeMs) {
                        this.logger.debug(`Discarding candle for ${symbol_id} at timestamp ${new Date(candleMs).toISOString()} (before session start ${new Date(alignedStartTimeMs).toISOString()})`);
                        continue;
                    }

                    candles.push({
                        symbol_id: symbol_id,
                        interval: '5',
                        open: open[i],
                        high: high[i],
                        low: low[i],
                        close: close[i],
                        timestamp: new Date(candleMs).toISOString(),
                    });

                    processedCount++;
                }

                // 5. Store candles via the UPSERT logic
                if (candles.length > 0) {
                    // Array is currently reverse-chronological because we iterated backwards.
                    candles.reverse();

                    this.logger.log(`Upserting ${candles.length} closed candles for ${symbol_id}`);
                    await this.supabaseService.storeCandles(candles);

                    try {
                        this.logger.log(`Firing CANDLES_SYNCED event for session ${sessionId} post-sync`);
                        this.eventEmitter.emit(SessionEvents.CANDLES_SYNCED, {
                            sessionId: sessionId,
                            symbolId: symbol_id
                        } as CandlesSyncedEvent);
                    } catch (zoneError) {
                        this.logger.error(`Error delegating CANDLES_SYNCED event for session ${sessionId}:`, zoneError);
                    }
                }

            } catch (error) {
                this.logger.error(`Error syncing candles for session ${sessionId}:`, error);
            }
        }

        this.logger.log('5-minute candle synchronization completed.');
    }

    /**
     * Instantly backfills history up to the current minute specifically for a newly spawned Session ID.
     * Prevents empty gaps on the active chart between the Session Start and the first Cron tick.
     */
    async backfillSessionCandles(sessionId: string, startedAtDate: Date) {
        const startTimeMs = Date.now();
        TradingLogger.logStepStart('CANDLE_SYNC_STARTED', { session_id: sessionId });
        this.logger.log(`Starting instantaneous historical backfill for newly created session: ${sessionId}`);

        if (!this.supabaseService.isDatabaseConnected()) {
            this.logger.warn('Database not connected. Skipping backfill.');
            return;
        }

        try {
            const symbolData = await this.supabaseService.getSymbolDataBySessionId(sessionId);
            if (!symbolData) {
                this.logger.warn(`Could not find symbol data for session backfill ${sessionId}`);
                return;
            }

            const { security_id, exchange_segment, instrument, user_id, symbol } = symbolData;

            const profile = await this.supabaseService.getProfile(user_id);
            if (!profile || !profile.dhan_access_token) {
                this.logger.warn(`No Dhan access token found for user ${user_id} during backfill (Session ${sessionId})`);
                return;
            }

            // Dhan historically accepts strings formatted in IST
            const now = new Date();

            const formatDate = (date: Date) => {
                const formatter = new Intl.DateTimeFormat('en-GB', {
                    timeZone: 'Asia/Kolkata',
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: false
                });

                const parts = formatter.formatToParts(date);
                const partMap: Record<string, string> = {};
                parts.forEach(p => partMap[p.type] = p.value);

                return `${partMap.year}-${partMap.month}-${partMap.day} ${partMap.hour}:${partMap.minute}:${partMap.second}`;
            };

            const fromDate = formatDate(startedAtDate);
            const toDate = formatDate(now);

            this.logger.log(`Backfilling ${symbol} from ${fromDate} to ${toDate}`);

            const requestBody: any = {
                securityId: security_id,
                exchangeSegment: exchange_segment,
                instrument: instrument || (exchange_segment === 'NSE_INDEX' ? 'INDEX' : 'EQUITY'),
                interval: '5',
                fromDate: fromDate,
                toDate: toDate,
            };

            if (exchange_segment === 'NSE_FNO') {
                requestBody.oi = false;
            }

            const apiUrl = `${config.dhan.baseUrl}/v2/charts/intraday`;
            const response = await dhanFetch(apiUrl, {
                method: 'POST',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    'access-token': profile.dhan_access_token,
                },
                body: JSON.stringify(requestBody),
            });

            if (!response.ok) {
                const errorText = await response.text();
                this.logger.error(`Dhan API error backfilling ${symbol}: ${response.status} - ${errorText}`);
                return;
            }

            const responseData = (await response.json()) as any;

            if (!responseData.open || !responseData.timestamp) {
                TradingLogger.logStepError('CANDLE_SYNC_FAILED', `Dhan API returned empty/invalid backfill data for ${symbol}`, { session_id: sessionId, symbol });
                this.logger.warn(`Dhan API returned empty/invalid backfill data for ${symbol}`);
                return;
            }

            const { open, high, low, close, timestamp: responseTimestamps } = responseData;
            const candles: Candle[] = [];

            // Discard partial (current interval) candles
            const currentIntervalStart = new Date(now);
            const minutes = currentIntervalStart.getMinutes();
            const remainder = minutes % 5;
            currentIntervalStart.setMinutes(minutes - remainder, 0, 0);
            const currentIntervalMs = currentIntervalStart.getTime();

            for (let i = 0; i < open.length; i++) {
                const candleMs = responseTimestamps[i] * 1000;

                if (candleMs >= currentIntervalMs) {
                    continue; // Skip the currently forming incomplete candle
                }

                // Align the session start time to the NEXT 5-minute interval boundary
                const sessionStartDate = new Date(startedAtDate);
                const sessionMinutes = sessionStartDate.getMinutes();
                const sessionRemainder = sessionMinutes % 5;
                if (sessionRemainder !== 0 || sessionStartDate.getSeconds() > 0 || sessionStartDate.getMilliseconds() > 0) {
                    sessionStartDate.setMinutes(sessionMinutes + (5 - sessionRemainder), 0, 0);
                }
                const alignedStartTimeMs = sessionStartDate.getTime();

                // Discard the candle if it's from BEFORE the session started
                if (candleMs < alignedStartTimeMs) {
                    continue; // Skip pre-session candles
                }

                candles.push({
                    symbol_id: symbolData.id,
                    interval: '5',
                    open: open[i],
                    high: high[i],
                    low: low[i],
                    close: close[i],
                    timestamp: new Date(candleMs).toISOString(),
                });
            }

            if (candles.length > 0) {
                this.logger.log(`Upserting ${candles.length} closed backfilled candles for ${symbol}`);
                await this.supabaseService.storeCandles(candles);

                try {
                    TradingLogger.logStepSuccess('CANDLE_SYNC_COMPLETED', { session_id: sessionId, symbol, candle_count: candles.length, duration_ms: Date.now() - startTimeMs });
                    this.logger.log(`Firing CANDLES_SYNCED event for session ${sessionId} post-backfill`);
                    this.eventEmitter.emit(SessionEvents.CANDLES_SYNCED, {
                        sessionId: sessionId,
                        symbolId: symbolData.id
                    } as CandlesSyncedEvent);
                } catch (zoneError) {
                    TradingLogger.logStepError('CANDLE_SYNC_DISPATCH_FAILED', zoneError, { session_id: sessionId });
                    this.logger.error(`Error delegating CANDLES_SYNCED event for session ${sessionId} backfill:`, zoneError);
                }
            } else {
                TradingLogger.logStepSuccess('CANDLE_SYNC_COMPLETED', { session_id: sessionId, symbol, candle_count: 0, notes: 'No closed candles to backfill', duration_ms: Date.now() - startTimeMs });
                this.logger.log(`No closed candles to backfill between ${fromDate} and ${toDate}`);
            }

        } catch (error) {
            TradingLogger.logStepError('CANDLE_SYNC_FAILED', error, { session_id: sessionId });
            this.logger.error(`Error backfilling candles for session ${sessionId}:`, error);
        }
    }
}
