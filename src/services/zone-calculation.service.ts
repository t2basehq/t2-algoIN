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

        // 1. Quick Exit: Check if we ALREADY have zones for this session to avoid redundant processing
        const existingZones = await this.supabaseService.getZonesForSession(sessionId);
        if (existingZones && existingZones.length > 0) {
            this.logger.log(`Session ${sessionId} already has an active zone. Exiting calculation.`);
            return { zones: existingZones };
        }

        // 2. Get session details
        const session = await this.supabaseService.getSymbolDataBySessionId(sessionId);
        if (!session) {
            this.logger.error(`Session not found: ${sessionId}`);
            return null;
        }

        const { id: symbolId, symbol, started_at } = session;
        this.logger.log(`Session Started At: ${started_at} for symbol ${symbol} (ID: ${symbolId})`);

        // 3. Fetch the last 2 candles for this session
        // Using descending order limit 2 to avoid timezone mismatch issues and date filtering
        const sessionCandles = await this.supabaseService.getLastNCandles(symbolId, 2);

        this.logger.log(`Found ${sessionCandles.length} recent candles for zone evaluation`);

        if (sessionCandles.length < 2) {
            this.logger.warn(`Not enough candles (${sessionCandles.length}) to evaluate a reversal yet.`);
            return null;
        }

        // 4. Find the FIRST valid reversal and create zones
        const zonesToStore: Zone[] = [];

        for (let i = 1; i < sessionCandles.length; i++) {
            const prev = sessionCandles[i - 1];
            const curr = sessionCandles[i];

            const prevColor = prev.close > prev.open ? 'GREEN' : 'RED';
            const currColor = curr.close > curr.open ? 'GREEN' : 'RED';

            // Skip Dooji as they don't have a color flip context
            if (prev.close === prev.open || curr.close === curr.open) {
                continue;
            }

            if (prevColor !== currColor) {
                // Found a color flip!
                const highestHigh = Math.max(prev.high, curr.high);
                const lowestLow = Math.min(prev.low, curr.low);
                const range = highestHigh - lowestLow;

                // 40-Point Range Filter
                if (range > 40) {
                    continue; // Skip, range too large
                }

                // If we reach here, we found the FIRST valid new reversal in real-time!
                const groupId = randomUUID();
                this.logger.log(`✅ SUCCESS: Found first valid reversal with range ${range.toFixed(2)} at ${prev.timestamp} -> ${curr.timestamp}. Preparing to store...`);

                // Add HIGH Zone
                zonesToStore.push({
                    trading_session_id: sessionId,
                    symbol_id: symbolId,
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
                    symbol_id: symbolId,
                    zone_group_id: groupId,
                    timeframe: prev.interval,
                    zone_type: 'LOW',
                    high: null,
                    low: lowestLow,
                    start_time: prev.timestamp,
                    end_time: curr.timestamp,
                    status: 'ACTIVE'
                });

                // We only want ONE zone pair per session
                break;
            }
        }

        if (zonesToStore.length === 0) {
            this.logger.log(`No new valid color reversals (range <= 40) found in ${sessionCandles.length} candles for session ${sessionId}`);
            return { zones: [] };
        }

        // 5. Store the new zone pairs
        this.logger.log(`Storing ${zonesToStore.length} new zones (${zonesToStore.length / 2} pairs) to database...`);
        const storedZones = await this.supabaseService.storeZones(zonesToStore);

        if (storedZones && storedZones.length > 0) {
            this.logger.log(`✅ SUCCESS: ${storedZones.length} zones successfully persisted to the database.`);
        } else {
            this.logger.error(`❌ ERROR: Zone creation triggered but failed to persist to database.`);
        }

        return {
            zones: storedZones || []
        };
    }
}
