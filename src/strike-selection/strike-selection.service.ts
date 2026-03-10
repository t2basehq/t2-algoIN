import { Injectable, Logger, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';

@Injectable()
export class StrikeSelectionService {
    private readonly logger = new Logger(StrikeSelectionService.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    async prepareStrikesForZones(tradingSessionId: string, zoneGroupId: string) {
        TradingLogger.logStepStart('STRIKE_SELECTION_STARTED', { session_id: tradingSessionId, zone_group_id: zoneGroupId });
        this.logger.log(`[StrikeSelection] Starting dual side precomputation for Session: ${tradingSessionId}, Group: ${zoneGroupId}`);
        
        const client = this.supabaseService.getClient();
        if (!client) {
            this.logger.error('[StrikeSelection] Database not connected');
            throw new InternalServerErrorException('Database not connected');
        }

        // --- Step 1: Fetch Zones data ---
        this.logger.log(`[StrikeSelection] Fetching zones data...`);
        const { data: zones, error: zonesError } = await client
            .from('zones')
            .select('*')
            .eq('trading_session_id', tradingSessionId)
            .eq('zone_group_id', zoneGroupId);

        if (zonesError || !zones || zones.length === 0) {
            this.logger.error(`[StrikeSelection] Zones fetch failed: ${zonesError?.message || 'Zones not found'}`);
            throw new NotFoundException(`Zones not found for session ${tradingSessionId} and group ${zoneGroupId}`);
        }
        
        // Find HIGH and LOW zones
        const highZone = zones.find(z => z.zone_type === 'HIGH');
        const lowZone = zones.find(z => z.zone_type === 'LOW');
        
        if (!highZone || !lowZone) {
            this.logger.error(`[StrikeSelection] Both HIGH and LOW zones are required. Found: ${zones.map(z => z.zone_type).join(', ')}`);
            throw new InternalServerErrorException('Missing HIGH or LOW zone for the given session and group');
        }

        this.logger.log(`[StrikeSelection] Zones fetched successfully. High Zone ID: ${highZone.id} (High: ${highZone.high}), Low Zone ID: ${lowZone.id} (Low: ${lowZone.low ?? lowZone.high}), Symbol ID: ${highZone.symbol_id}`);

        // Extract prices safely, as sometimes the single price is saved under the 'high' column regardless of zone_type
        const highPrice = highZone.high ?? highZone.low;
        const lowPrice = lowZone.low ?? lowZone.high;

        // --- Step 2: Calculate ATM Strikes ---
       const STRIKE_STEP = 50;

        const atmHigh =
          Math.floor(Number(highPrice) / STRIKE_STEP) * STRIKE_STEP; // CE

        const atmLow =
          Math.ceil(Number(lowPrice) / STRIKE_STEP) * STRIKE_STEP;   // PE
        this.logger.log(`[StrikeSelection] Calculated ATM Strikes - HIGH (CE): ${atmHigh}, LOW (PE): ${atmLow}`);

        // --- Step 3: Determine Expiry Date ---
        this.logger.log(`[StrikeSelection] Determining correct expiry date...`);
        // Get today's date in YYYY-MM-DD
        const todayDate = new Date().toISOString().split('T')[0];
        
        // 1. Fetch nearest available expiry
        const { data: closestExpData, error: closestExpError } = await client
            .from('option_contracts')
            .select('expiry_date')
            .eq('underlying_symbol_id', highZone.symbol_id)
            .gte('expiry_date', todayDate)
            .order('expiry_date', { ascending: true })
            .limit(1)
            .single();

        if (closestExpError || !closestExpData) {
            this.logger.error(`[StrikeSelection] Failed to determine closest expiry: ${closestExpError?.message || 'No active dates'}`);
            throw new InternalServerErrorException('Cannot determine option expiry date');
        }

        const currentExpiry = closestExpData.expiry_date;
        this.logger.log(`[StrikeSelection] Current nearest expiry detected: ${currentExpiry} | Today: ${todayDate}`);
        
        let resolvedExpiry = currentExpiry;

        // 2. Check if today IS the expiry day 
        if (todayDate === currentExpiry) {
            this.logger.warn(`[StrikeSelection] EXPIRY DAY DETECTED → Switching to next week's expiry options`);
            
            const { data: nextExpData, error: nextExpError } = await client
                .from('option_contracts')
                .select('expiry_date')
                .eq('underlying_symbol_id', highZone.symbol_id)
                .gt('expiry_date', currentExpiry)
                .order('expiry_date', { ascending: true })
                .limit(1)
                .single();

            if (nextExpError || !nextExpData) {
               this.logger.error(`[StrikeSelection] Failed to fetch NEXT week expiry: ${nextExpError?.message || 'No future dates'}`);
               throw new InternalServerErrorException('No future expiry dates available beyond today');
            }
            resolvedExpiry = nextExpData.expiry_date;
        } else {
            this.logger.log(`[StrikeSelection] Using current week expiry: ${resolvedExpiry}`);
        }

        this.logger.log(`[StrikeSelection] FINAL Expiry Selected: ${resolvedExpiry}`);

        // --- Step 4: Fetch Option Contracts ---
        this.logger.log(`[StrikeSelection] Fetching option contracts for CE and PE... Symbol: ${highZone.symbol_id}, CE: ${atmHigh}, PE: ${atmLow}`);
        
        // Fetch HIGH side contract (CE)
        const { data: ceContracts, error: ceError } = await client
            .from('option_contracts')
            .select('*')
            .eq('underlying_symbol_id', highZone.symbol_id)
            .eq('strike_price', atmHigh)
            .eq('option_type', 'CE')
            .eq('is_active', true)
            .eq('expiry_date', resolvedExpiry)
            .limit(1);

        if (ceError || !ceContracts || ceContracts.length === 0) {
            this.logger.error(`[StrikeSelection] Failed to fetch CE contract: ${ceError?.message || 'No active contracts found for the selected expiry'}`);
            throw new NotFoundException(`No active CE contract found for strike ${atmHigh} and expiry ${resolvedExpiry}`);
        }
        const ceContract = ceContracts[0];
        this.logger.log(`[StrikeSelection] Found CE Contract: ${ceContract.id} with expiry ${ceContract.expiry_date}`);

        // Fetch LOW side contract (PE)
        const { data: peContracts, error: peError } = await client
            .from('option_contracts')
            .select('*')
            .eq('underlying_symbol_id', lowZone.symbol_id)
            .eq('strike_price', atmLow)
            .eq('option_type', 'PE')
            .eq('is_active', true)
            .eq('expiry_date', resolvedExpiry)
            .limit(1);

        if (peError || !peContracts || peContracts.length === 0) {
            this.logger.error(`[StrikeSelection] Failed to fetch PE contract: ${peError?.message || 'No active contracts found for the selected expiry'}`);
            throw new NotFoundException(`No active PE contract found for strike ${atmLow} and expiry ${resolvedExpiry}`);
        }
        const peContract = peContracts[0];
        this.logger.log(`[StrikeSelection] Found PE Contract: ${peContract.id} with expiry ${peContract.expiry_date}`);

        // --- Step 4: Insert Two Records ---
        this.logger.log(`[StrikeSelection] Proceeding to upsert strike selections into DB...`);
        const strikeSelections = [
            {
                zone_group_id: zoneGroupId,
                option_contract_id: ceContract.id,
                atm_price: atmHigh,
                option_type: 'CE',
                breakout_side: 'HIGH'
            },
            {
                zone_group_id: zoneGroupId,
                option_contract_id: peContract.id,
                atm_price: atmLow,
                option_type: 'PE',
                breakout_side: 'LOW'
            }
        ];

        // Idempotent upsert transaction on conflict of (zone_group_id, breakout_side)
        const { error: insertError } = await client
            .from('strike_selections')
            .upsert(strikeSelections, { onConflict: 'zone_group_id, breakout_side' });

        if (insertError) {
            TradingLogger.logStepError('STRIKE_SELECTION_FAILED', insertError, { session_id: tradingSessionId });
            this.logger.error(`[StrikeSelection] Failed to insert/upsert strike selections: ${insertError.message}`);
            throw new InternalServerErrorException(`Failed to save strike selections: ${insertError.message}`);
        }
        
        TradingLogger.logStepSuccess('STRIKE_SELECTION_COMPLETED', { session_id: tradingSessionId, ce_contract_id: ceContract.id, pe_contract_id: peContract.id, atm_price_ce: atmHigh, atm_price_pe: atmLow });
        this.logger.log(`[StrikeSelection] Successfully completed upsert transaction for both strikes!`);

        // Return structured response
        return {
            trading_session_id: tradingSessionId,
            zone_group_id: zoneGroupId,
            high_side: {
                strike: atmHigh,
                option_type: 'CE',
                expiry_date: ceContract.expiry_date
            },
            low_side: {
                strike: atmLow,
                option_type: 'PE',
                expiry_date: peContract.expiry_date
            }
        };
    }
}
