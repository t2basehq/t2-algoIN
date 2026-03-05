import { Injectable, Logger, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';

@Injectable()
export class SlCalculationService {
    private readonly logger = new Logger(SlCalculationService.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    async computeSLForZone(zoneGroupId: string) {
        TradingLogger.logStepStart('SL_CALCULATION_STARTED', { zone_group_id: zoneGroupId });
        this.logger.log(`[SL-Engine] Starting SL computation for Zone Group: ${zoneGroupId}`);
        
        const client = (this.supabaseService as any).serviceRoleClient || this.supabaseService.getClient();

        // 1. Fetch Zone Details to get timeframe boundaries
        const { data: zones, error: zoneError } = await client
            .from('zones')
            .select('start_time, end_time, trading_session_id')
            .eq('zone_group_id', zoneGroupId)
            .limit(1);

        if (zoneError || !zones || zones.length === 0) {
            this.logger.error(`[SL-Engine] Zone group not found: ${zoneGroupId}`);
            throw new NotFoundException(`Zone details not found for group ${zoneGroupId}`);
        }

        const zone = zones[0];
        const sessionId = zone.trading_session_id;

        // Fetch session details for symbolId and strategyId
        const { data: sessionData } = await client
            .from('trading_sessions')
            .select('symbol_id, strategy_instance_id')
            .eq('id', sessionId)
            .single();

        // Audit Log: SL Start
        await client.from('audit_logs').insert([{
            session_id: sessionId || null,
            zone_group_id: zoneGroupId,
            event_type: 'SL_CALCULATION_START',
            level: 'INFO',
            message: `Starting SL computation for Zone Group: ${zoneGroupId}`,
            context: {}
        }]);

        if (!zone.start_time || !zone.end_time) {
            this.logger.error(`[SL-Engine] invalid zone times for: ${zoneGroupId}`);
            throw new InternalServerErrorException('Zone start and end times must be defined');
        }

        let startD = new Date(zone.start_time);
        let endD = new Date(zone.end_time);
        
        // Ensure chronological order
        if (startD.getTime() > endD.getTime()) {
            const temp = startD;
            startD = endD;
            endD = temp;
        }

        const fromTimeIso = startD.toISOString();
        const toTimeIso = endD.toISOString();

        // 2. Fetch Strike Selections
        const { data: strikes, error: strikesError } = await client
            .from('strike_selections')
            .select('option_contract_id')
            .eq('zone_group_id', zoneGroupId);

        if (strikesError || !strikes || strikes.length === 0) {
            this.logger.error(`[SL-Engine] No strike selections found for: ${zoneGroupId}`);
            throw new NotFoundException('Strike selections missing');
        }

        const results = [];
        const slRecordsToUpsert = [];

        // 3. For each option contract, compute SL
        for (const strike of strikes) {
            const contractId = strike.option_contract_id;
            
            // 4. Get MIN(low) after validating exactly 2 candles exist
            const { data: candles, error: candleError } = await client
                .from('option_candles_5m')
                .select('low, time')
                .eq('option_contract_id', contractId)
                .gte('time', fromTimeIso)
                .lte('time', toTimeIso)
                .order('time', { ascending: true });
                

            if (candleError) {
                this.logger.error(`[SL-Engine] Error fetching candles for contract ${contractId}: ${candleError.message}`);
                throw new InternalServerErrorException(`Database error fetching candles for SL computation on contract ${contractId}`);
            }

            if (!candles || candles.length !== 2) {
                const count = candles ? candles.length : 0;
                const warnMsg = `[SL-Engine] Expected exactly 2 candles for SL calculation on contract ${contractId}, but found ${count}. Skipping SL computation.`;
                this.logger.warn(warnMsg);
                
                // Insert WARN audit log
                await client.from('audit_logs').insert([{
                    session_id: sessionId || null,
                    zone_group_id: zoneGroupId,
                    option_contract_id: contractId,
                    event_type: 'SL_CALCULATION_WARNING',
                    level: 'WARN',
                    message: warnMsg,
                    context: { count, fromTimeIso, toTimeIso }
                }]);

                // Return controlled error for this strike
                throw new InternalServerErrorException(`Invalid candle count (${count}) for SL calculation on contract ${contractId}`);
            }

            // Find the MIN(low) programmatically now that we have the 2 candles
            const lowestLow = Math.min(Number(candles[0].low), Number(candles[1].low));

            // 5. Compute SL logic
            // SL = lowest_low - (lowest_low * 0.01) => lowest_low * 0.99
            const slRaw = lowestLow * 0.99;
            
            // Round down to nearest 0.05 tick size
            const tickSize = 0.05;
            const slFinal = Math.floor(slRaw / tickSize) * tickSize;
            
            // Format numeric precision safely to 2 decimal places to avoid float trailing issues
            const formattedLowestLow = Number(lowestLow.toFixed(2));
            const formattedSlPrice = Number(slFinal.toFixed(2));

            this.logger.debug(`[SL-Engine] Computed SL for ${contractId}: Low: ${formattedLowestLow}, target SL: ${formattedSlPrice}`);

            slRecordsToUpsert.push({
                zone_group_id: zoneGroupId,
                option_contract_id: contractId,
                lowest_low: formattedLowestLow,
                sl_price: formattedSlPrice
            });

            results.push({
                option_contract_id: contractId,
                lowestLow: formattedLowestLow,
                slPrice: formattedSlPrice
            });
        }

        // 6. Save to zone_sl_levels
        if (slRecordsToUpsert.length > 0) {
            const { error: upsertError } = await client
                .from('zone_sl_levels')
                .upsert(slRecordsToUpsert, { onConflict: 'zone_group_id, option_contract_id' });

            if (upsertError) {
                TradingLogger.logStepError('SL_CALCULATION_FAILED', upsertError, { zone_group_id: zoneGroupId });
                this.logger.error(`[SL-Engine] Failed to save SL levels: ${upsertError.message}`);
                throw new InternalServerErrorException(`Could not save computed SL levels: ${upsertError.message}`);
            }
        }

        TradingLogger.logStepSuccess('SL_CALCULATION_COMPLETED', { zone_group_id: zoneGroupId, contracts_processed: results.length });
        this.logger.log(`[SL-Engine] Successfully calculated and saved SL for ${results.length} contracts.`);

        // Audit Log: SL Success
        await client.from('audit_logs').insert([{
            session_id: sessionId || null,
            zone_group_id: zoneGroupId,
            event_type: 'SL_CALCULATION_SUCCESS',
            level: 'INFO',
            message: `Successfully calculated and saved SL for ${results.length} contracts.`,
            context: { contractsProcessed: results.length }
        }]);

        // 7. Return payload
        return {
            sessionId,
            symbolId: sessionData?.symbol_id,
            strategyInstanceId: sessionData?.strategy_instance_id,
            zoneGroupId,
            results
        };
    }
}
