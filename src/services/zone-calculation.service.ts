import { Injectable, Logger, HttpException, HttpStatus } from "@nestjs/common";
import { SupabaseService } from "./supabase.service.js";
import { Candle, Zone } from "../common/types/database.types.js";
import { randomUUID } from "crypto";
import { TradingLogger } from "../common/logger/trading.logger.js";

@Injectable()
export class ZoneCalculationService {
  private readonly logger = new Logger(ZoneCalculationService.name);
  // In-memory lock to prevent race conditions from concurrent duplicate events
  private activeCalculations = new Set<string>();

  constructor(private readonly supabaseService: SupabaseService) { }

  /**
   * Calculate and store all zones (High/Low pairs) identified in a given session
   */
  async calculateAndStoreZone(sessionId: string) {
    // Idempotency Lock: Prevent concurrent executions for the same session
    if (this.activeCalculations.has(sessionId)) {
      this.logger.warn(
        `Calculation already in progress for session ${sessionId}. Ignoring duplicate request.`,
      );
      return null;
    }

    this.activeCalculations.add(sessionId);

    try {
      TradingLogger.logStepStart('ZONE_CALCULATION_STARTED', { session_id: sessionId });
      this.logger.log(
        `[SIMPLIFIED] Calculating zones for session: ${sessionId}`,
      );

      // 1. Quick Exit: Check if we ALREADY have zones for this session to avoid redundant processing
      const existingZones =
        await this.supabaseService.getZonesForSession(sessionId);
      if (existingZones && existingZones.length > 0) {
        TradingLogger.logStepSuccess('ZONE_CALCULATION_BYPASSED', { session_id: sessionId, reason: 'Session already has active zone' });
        this.logger.log(
          `Session ${sessionId} already has an active zone. Exiting calculation.`,
        );
        return { zones: existingZones };
      }

      // 2. Get session details
      const session =
        await this.supabaseService.getSymbolDataBySessionId(sessionId);
      if (!session) {
        this.logger.error(`Session not found: ${sessionId}`);
        return null;
      }

      const { id: symbolId, symbol, started_at, state } = session;

      // 3. MASTER LOCK: Only ever calculate zones if the session is currently looking for them.
      if (state !== "INITIAL" && state !== "ZONE_CALCULATING" && state !== "SEARCH_NEW_ZONE") {
        this.logger.log(
          `Session ${sessionId} is in state ${state} (Not INITIAL or SEARCH_NEW_ZONE). Skipping redundant zone scan.`,
        );
        return { zones: existingZones || [] }; // Return gracefully
      }

      this.logger.log(
        `Session Started At: ${started_at} for symbol ${symbol} (ID: ${symbolId})`,
      );

      // Get dynamic SL Limit for range bounding
      const slLimit =
        await this.supabaseService.getStrategySLLimitForSession(sessionId);
      this.logger.log(
        `Using SL Pair Bound Limit of ${slLimit} for Session ${sessionId}`,
      );

      // Fetch the last zone group for duplicate check and to determine candle start time
      const lastZoneGroup = await this.supabaseService.getLastZoneGroupForSession(sessionId);
      
      let candleStartTime = started_at;
      let prevZoneHigh: number | null = null;
      let prevZoneLow: number | null = null;
      
      // ⭐ PRIORITY: If search_zone_started_at is set (happens after TP), always use it as the strict
      // candle fetch start point to find fresh market structure.
      // IMPORTANT: Do NOT check state name here — by the time ZoneCalculationService runs,
      // the engine listener has already transitioned the state to ZONE_CALCULATING (atomic lock),
      // so checking state === 'SEARCH_NEW_ZONE' would always be false and incorrectly fall back
      // to oldZone.end_time, causing the old-candle reuse bug.
      if (session.search_zone_started_at) {
        candleStartTime = session.search_zone_started_at;
        this.logger.log(
            `[ZoneCalculationService] ⭐ FRESH ZONE SEARCH: search_zone_started_at is set (${candleStartTime}). Using as strict candle fetch start point to prevent old candle reuse. Current state: ${state}`
        );
      } else if (lastZoneGroup && lastZoneGroup.length > 0) {
        // Fallback: No post-TP search in progress, use where the last zone ended
        candleStartTime = lastZoneGroup[0].end_time;
        this.logger.log(
          `[ZoneCalculationService] No search_zone_started_at found. Using last zone group end time as start: ${candleStartTime}`,
        );
      }

      if (lastZoneGroup && lastZoneGroup.length > 0) {
        const highZone = lastZoneGroup.find(z => z.zone_type === 'HIGH');
        const lowZone = lastZoneGroup.find(z => z.zone_type === 'LOW');
        if (highZone && highZone.high) prevZoneHigh = highZone.high;
        if (lowZone && lowZone.low) prevZoneLow = lowZone.low;
      }

      // 4. Fetch candles starting ON OR AFTER the determined start time.
      // We grab a healthy chunk (e.g. 100) and scan forward to simulate the passage of time.
      const sessionCandles = await this.supabaseService.getLastNCandles(
        symbolId,
        100,
        "5",
        candleStartTime,
      );

      this.logger.log(
        `[ZoneCalculationService] Session State: ${state} | search_zone_started_at: ${session.search_zone_started_at ?? 'null'} | Fetching candles after: ${candleStartTime} | Candles Retrieved: ${sessionCandles.length}`,
      );

      if (sessionCandles.length < 2) {
        this.logger.warn(
          `Not enough candles (${sessionCandles.length}) to evaluate a reversal yet since ${started_at}.`,
        );
        return null;
      }

      // 5. Find the FIRST valid reversal and create zones
      const zonesToStore: Zone[] = [];

      for (let i = 1; i < sessionCandles.length; i++) {
        const prev = sessionCandles[i - 1];
        const curr = sessionCandles[i];

        const prevColor = prev.close > prev.open ? "GREEN" : "RED";
        const currColor = curr.close > curr.open ? "GREEN" : "RED";

        // Skip Dooji as they don't have a color flip context
        if (prev.close === prev.open || curr.close === curr.open) {
          continue;
        }

        if (prevColor !== currColor) {
          // Found a color flip!
          const highestHigh = Math.max(prev.high, curr.high);
          const lowestLow = Math.min(prev.low, curr.low);
          const range = highestHigh - lowestLow;

          // Dynamic Range Filter based on Strategy
          if (range > slLimit) {
            continue; // Skip, range too large
          }

          // Duplicate Zone Protection
          // Prevent calculating the exact same zone if it hasn't genuinely formed a new range
          if (
            prevZoneHigh !== null && 
            prevZoneLow !== null && 
            highestHigh === prevZoneHigh && 
            lowestLow === prevZoneLow
          ) {
            this.logger.log(
              `⚠️ Duplicate Zone Detected: High ${highestHigh}, Low ${lowestLow}. Skipping to find next genuine reversal...`
            );
            continue;
          }

          // If we reach here, we found the FIRST valid new reversal in real-time!
          const groupId = randomUUID();
          TradingLogger.logStepSuccess('ZONE_IDENTIFIED', { session_id: sessionId, zone_group_id: groupId, high_price: highestHigh, low_price: lowestLow, range: range });

          this.logger.log(
            `✅ SUCCESS: Found first valid reversal with range ${range.toFixed(2)} at ${prev.timestamp} -> ${curr.timestamp}. Preparing to store...`,
          );

          // Add HIGH Zone
          zonesToStore.push({
            trading_session_id: sessionId,
            symbol_id: symbolId,
            zone_group_id: groupId,
            timeframe: prev.interval,
            zone_type: "HIGH",
            high: highestHigh,
            low: null,
            start_time: prev.timestamp,
            end_time: curr.timestamp,
            status: "ACTIVE",
          });

          // Add LOW Zone
          zonesToStore.push({
            trading_session_id: sessionId,
            symbol_id: symbolId,
            zone_group_id: groupId,
            timeframe: prev.interval,
            zone_type: "LOW",
            high: null,
            low: lowestLow,
            start_time: prev.timestamp,
            end_time: curr.timestamp,
            status: "ACTIVE",
          });

          // We only want ONE zone pair per session
          break;
        }
      }

      if (zonesToStore.length === 0) {
        this.logger.log(
          `No new valid color reversals (range <= ${slLimit}) found in ${sessionCandles.length} candles for session ${sessionId}`,
        );
        return { zones: [] };
      }

      // 6. Store the new zone pairs
      this.logger.log(
        `Storing ${zonesToStore.length} new zones (${zonesToStore.length / 2} pairs) to database...`,
      );
      const storedZones = await this.supabaseService.storeZones(zonesToStore);

      if (storedZones && storedZones.length > 0) {
        TradingLogger.logStepSuccess('ZONE_SAVED', { session_id: sessionId, zone_count: storedZones.length });
        this.logger.log(
          `✅ SUCCESS: ${storedZones.length} zones successfully persisted to the database.`,
        );
      } else {
        TradingLogger.logStepError('ZONE_SAVE_FAILED', new Error('Failed to persist zones'), { session_id: sessionId });
        this.logger.error(
          `❌ ERROR: Zone creation triggered but failed to persist to database.`,
        );
      }

      return {
        zones: storedZones || [],
      };
    } catch (e: any) {
      TradingLogger.logStepError('ZONE_CALCULATION_FAILED', e, { session_id: sessionId });
      throw e;
    } finally {
      this.activeCalculations.delete(sessionId);
    }
  }

  /**
   * Checks if new candles have broken out of an established zone pair
   * for a session currently in WAITING_BREAKOUT state.
   */
  async checkForBreakout(sessionId: string) {
    this.logger.log(
      `[SIMPLIFIED] Checking for breakouts for session: ${sessionId}`,
    );

    // 1. Verify session state
    const session =
      await this.supabaseService.getSymbolDataBySessionId(sessionId);
    if (!session || session.state !== "WAITING_BREAKOUT") {
      this.logger.log(
        `Session ${sessionId} is not in WAITING_BREAKOUT state (current: ${session?.state}). Skipping breakout check.`,
      );
      return null;
    }

    // 2. Fetch the active zones for this session
    const activeZones =
      await this.supabaseService.getZonesForSession(sessionId);
    if (!activeZones || activeZones.length < 2) {
      this.logger.warn(
        `Session ${sessionId} lacks a complete zone pair for breakout evaluation.`,
      );
      return null;
    }

    const highZone = activeZones.find((z) => z.zone_type === "HIGH");
    const lowZone = activeZones.find((z) => z.zone_type === "LOW");

    if (
      !highZone ||
      !lowZone ||
      highZone.high === null ||
      lowZone.low === null
    ) {
      this.logger.warn(`Session ${sessionId} zone pair data is incomplete.`);
      return null;
    }

    const highestHigh = highZone.high;
    const lowestLow = lowZone.low;
    const zoneEndTimeMs = new Date(highZone.end_time).getTime();

    // 3. Fetch recent candles to scan
    const sessionCandles = await this.supabaseService.getLastNCandles(
      session.id,
      100,
      "5",
      session.started_at,
    );

    // Filter candles that occurred *after* the zone was completely formed
    const subsequentCandles = sessionCandles.filter(
      (c) => new Date(c.timestamp).getTime() > zoneEndTimeMs,
    );

    if (subsequentCandles.length === 0) {
      this.logger.log(
        `No new candles to evaluate for breakout since zone formation at ${highZone.end_time}.`,
      );
      return null;
    }

    // 4. Evaluate breakout logic
    for (const candle of subsequentCandles) {
      if (candle.close > highestHigh) {
        this.logger.log(
          `🚀 BULLISH Breakout Detected! Candle closing at ${candle.close} breached highest high ${highestHigh}`,
        );
        return {
          sessionId,
          symbolId: session.id,
          zoneGroupId: highZone.zone_group_id,
          breakoutType: "BULLISH",
          breakoutCandle: candle,
        };
      }

      if (candle.close < lowestLow) {
        this.logger.log(
          `🩸 BEARISH Breakout Detected! Candle closing at ${candle.close} breached lowest low ${lowestLow}`,
        );
        return {
          sessionId,
          symbolId: session.id,
          zoneGroupId: lowZone.zone_group_id,
          breakoutType: "BEARISH",
          breakoutCandle: candle,
        };
      }
    }

    this.logger.log(
      `No breakout detected yet for session ${sessionId} across ${subsequentCandles.length} subsequent candles.`,
    );
    return null;
  }
}
