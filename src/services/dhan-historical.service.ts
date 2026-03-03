import { Injectable, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { SupabaseService } from './supabase.service.js';
import { ZoneCalculationService } from './zone-calculation.service.js';
import { dhanFetch } from '../utils/rate-limiter.js';
import { config } from '../config/config.js';
import { Candle } from '../common/types/database.types.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SessionEvents, CandlesSyncedEvent } from '../sessions/session.events.js';

@Injectable()
export class DhanHistoricalService {
    private readonly logger = new Logger(DhanHistoricalService.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly eventEmitter: EventEmitter2,
    ) { }

    /**
     * Fetch intraday data from Dhan and store it in the database
     */
    async fetchAndStoreIntradayData(
        userId: string,
        sessionId: string,
        interval: string = '5',
    ) {
        // 1. Get symbol data and session details
        const sessionData = await this.supabaseService.getSymbolDataBySessionId(sessionId);
        if (!sessionData) {
            throw new HttpException('Session or Symbol data not found', HttpStatus.NOT_FOUND);
        }

        const { user_id, started_at, ended_at, symbol, security_id, exchange_segment, instrument } = sessionData;

        // 2. Security Check: Only the session owner can trigger historical data fetch
        if (userId !== user_id) {
            throw new HttpException('Unauthorized: You do not own this session', HttpStatus.FORBIDDEN);
        }

        // 3. Get session owner's Dhan access token from their profile
        const profile = await this.supabaseService.getProfile(user_id);
        if (!profile || !profile.dhan_access_token) {
            throw new HttpException(
                'Dhan access token not found in user profile',
                HttpStatus.UNAUTHORIZED,
            );
        }

        // 4. Format dates for Dhan API (YYYY-MM-DD HH:mm:ss)
        const formatDate = (dateStr: string) => {
            const date = new Date(dateStr);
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

        // Shift dates to ensure boundary candles (9:15 and 3:15) are included
        const shiftedStartedAt = new Date(new Date(started_at).getTime() - 60 * 1000).toISOString();
        const shiftedEndedAt = ended_at
            ? new Date(new Date(ended_at).getTime() + 300 * 1000).toISOString()
            : new Date().toISOString();

        const fromDate = formatDate(shiftedStartedAt);
        const toDate = formatDate(shiftedEndedAt);

        // 5. Prepare Dhan API request
        const requestBody: any = {
            securityId: security_id,
            exchangeSegment: exchange_segment,
            instrument: instrument || (exchange_segment === 'NSE_INDEX' ? 'INDEX' : 'EQUITY'),
            interval: interval,
            fromDate: fromDate,
            toDate: toDate,
        };

        // Dhan strictly rejects the `oi` parameter for non-FNO segments (DH-905 Input_Exception)
        if (exchange_segment === 'NSE_FNO') {
            requestBody.oi = false;
        }

        try {
            const apiUrl = `${config.dhan.baseUrl}/v2/charts/intraday`;
            this.logger.log(`Fetching intraday data for symbol ${symbol} (${security_id}) from ${fromDate} to ${toDate} (Widened for boundaries)`);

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
                this.logger.error(`Dhan API error: ${response.status} - ${errorText}`);
                throw new HttpException(
                    `Dhan API error: ${response.status} - ${errorText}`,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            const responseData = (await response.json()) as any;

            // 6. Parse response into Candle objects
            if (!responseData.open || !responseData.timestamp) {
                this.logger.error('Dhan API response missing required OHLC data', responseData);
                throw new HttpException('Failed to fetch data from Dhan: Invalid or empty response', HttpStatus.BAD_GATEWAY);
            }

            const { open, high, low, close, timestamp: responseTimestamps } = responseData;
            const candles: Candle[] = [];

            for (let i = 0; i < open.length; i++) {
                candles.push({
                    symbol_id: symbol,
                    interval: interval,
                    open: open[i],
                    high: high[i],
                    low: low[i],
                    close: close[i],
                    timestamp: new Date(responseTimestamps[i] * 1000).toISOString(),
                });
            }

            // 7. Store candles in database
            if (candles.length > 0) {
                this.logger.log(`Storing ${candles.length} candles for ${symbol}`);
                await this.supabaseService.storeCandles(candles);

                // 8. IMPORTANT: Delegate Zone finding to background event queue
                try {
                    this.logger.log(`Firing CANDLES_SYNCED event for session ${sessionId}`);
                    this.eventEmitter.emit(SessionEvents.CANDLES_SYNCED, {
                        sessionId: sessionId,
                        symbolId: security_id
                    } as CandlesSyncedEvent);
                } catch (engineError) {
                    this.logger.error(`Error passing state block to session engine for ${sessionId}:`, engineError);
                }
            }

            return {
                success: true,
                message: `Successfully fetched and stored ${candles.length} candles and delegated to engine.`,
                count: candles.length,
                data: null
            };

        } catch (error) {
            if (error instanceof HttpException) throw error;
            this.logger.error('Unexpected error fetching intraday data:', error);
            throw new HttpException(
                'Internal server error while fetching historical data',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }
}
