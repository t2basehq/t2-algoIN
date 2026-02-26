import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { SupabaseService } from './supabase.service.js';
import { Candle, Zone } from '../common/types/database.types.js';
import { randomUUID } from 'crypto';

@Injectable()
export class ZoneCalculationService {
    private readonly logger = new Logger(ZoneCalculationService.name);

    constructor(private readonly supabaseService: SupabaseService) { }

    /**
     * Calculate and store all zones (High/Low pairs) identified in a given session
     */
    async calculateAndStoreZone(sessionId: string) {
        this.logger.log(`[SIMPLIFIED] Calculating zones for session: ${sessionId}`);

        // 1. Get session details
        const session = await this.supabaseService.getSymbolDataBySessionId(sessionId);
        if (!session) {
            this.logger.error(`Session not found: ${sessionId}`);
            return null;
        }

        const { symbol, started_at } = session;
        this.logger.log(`Session Started At: ${started_at} for symbol ${symbol}`);

        // 2. Fetch candles for this session
        const allCandles = await this.supabaseService.getCandlesForSession(sessionId, symbol);

        // Filter candles strictly >= started_at (Matching the chart start)
        const sessionStartTime = new Date(started_at).getTime();
        const sessionCandles = allCandles.filter(c => new Date(c.timestamp).getTime() >= sessionStartTime);

        this.logger.log(`Found ${sessionCandles.length} candles after the session start time`);

        if (sessionCandles.length < 2) {
            this.logger.warn(`Not enough candles (${sessionCandles.length}) after start time ${started_at} to find a reversal.`);
            return null;
        }

        // 3. Find ALL non-overlapping color reversals
        const zonesToStore: Zone[] = [];

        for (let i = 1; i < sessionCandles.length; i++) {
            const prev = sessionCandles[i - 1];
            const curr = sessionCandles[i];

            const prevColor = prev.close > prev.open ? 'GREEN' : 'RED';
            const currColor = curr.close > curr.open ? 'GREEN' : 'RED';

            // Logs for EVERY check to see where it stops
            this.logger.log(`Checking pair: ${prev.timestamp} (${prevColor}) and ${curr.timestamp} (${currColor})`);

            // Skip Dooji as they don't have a color flip context
            if (prev.close === prev.open || curr.close === curr.open) {
                this.logger.log(`Skipping: Dooji candle detected at ${prev.timestamp} or ${curr.timestamp}`);
                continue;
            }

            if (prevColor !== currColor) {
                // Found a color flip!
                const highestHigh = Math.max(prev.high, curr.high);
                const lowestLow = Math.min(prev.low, curr.low);
                const range = highestHigh - lowestLow;

                this.logger.log(`Found potential reversal at ${prev.timestamp} -> ${curr.timestamp}. Range: ${range.toFixed(2)}`);

                // 40-Point Range Filter
                if (range > 40) {
                    this.logger.log(`SKIPPING: Range too large (${range.toFixed(2)} > 40)`);
                    continue;
                }

                // If we reach here, we found a VALID reversal!
                const groupId = randomUUID();
                this.logger.log(`✅ SUCCESS: Found valid reversal with range ${range.toFixed(2)}. Storing...`);

                // Add HIGH Zone
                zonesToStore.push({
                    trading_session_id: sessionId,
                    symbol_id: symbol,
                    zone_group_id: groupId,
                    timeframe: prev.interval,
                    zone_type: 'HIGH',
                    high: highestHigh,
                    low: null,
                    start_time: prev.timestamp,
                    end_time: curr.timestamp,
                    status: 'ACTIVE'
                });

                // Add LOW Zone
                zonesToStore.push({
                    trading_session_id: sessionId,
                    symbol_id: symbol,
                    zone_group_id: groupId,
                    timeframe: prev.interval,
                    zone_type: 'LOW',
                    high: null,
                    low: lowestLow,
                    start_time: prev.timestamp,
                    end_time: curr.timestamp,
                    status: 'ACTIVE'
                });

                // IMPORTANT: Increment i to skip the 'curr' candle so it cannot be reused as 'prev' for the next pair
                i++;
            }
        }

        if (zonesToStore.length === 0) {
            this.logger.warn(`No valid color reversals (range <= 40) found in ${sessionCandles.length} candles for session ${sessionId}`);
            return null;
        }

        // 4. Store the zone pairs
        this.logger.log(`Storing ${zonesToStore.length / 2} zone pairs to database...`);
        return await this.supabaseService.storeZones(zonesToStore);
    }
}
