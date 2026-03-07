import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { RedisService } from '../redis/redis.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';

export interface ExecutionPlan {
    zone_group_id: string;
    strategy_instance_id: string;
    option_contract_id: string;
    breakout_side: 'HIGH' | 'LOW';
    option_type: 'CE' | 'PE';
    security_id: string;
    exchange_segment: string;
    quantity: number;
    sl_price: number;
    capital_used: number;
    transaction_type: 'BUY' | 'SELL';
    order_type: 'MARKET' | 'LIMIt';
    dhan_client_id: string;
    computed_at: string;
    spot_zone_high?: number;
    spot_zone_low?: number;
    risk_reward_ratio?: number;
}

@Injectable()
export class ExecutionPrecomputeService {
    private readonly logger = new Logger(ExecutionPrecomputeService.name);

    constructor(
        private readonly supabase: SupabaseService,
        private readonly redisService: RedisService
    ) {}

    async prepareExecutionPlan(zoneGroupId: string, sessionId: string): Promise<{ success: boolean; redis_key: string }> {
        TradingLogger.logStepStart('EXECUTION_PRECOMPUTE_STARTED', { zone_group_id: zoneGroupId, session_id: sessionId });
        // 1. Fetch Zone Group (need symbol_id and to verify existence)
        const { data: zones, error: zoneError } = await this.supabase.getServiceRoleClient()!
            .from('zones')
            .select('*')
            .eq('zone_group_id', zoneGroupId);

        if (zoneError || !zones || zones.length === 0) {
            TradingLogger.logStepError('EXECUTION_PRECOMPUTE_FAILED', new Error(`Zone group not found`), { zone_group_id: zoneGroupId });
            throw new NotFoundException(`Zone group ${zoneGroupId} not found`);
        }
        
        const highZone = zones.find(z => z.zone_type === 'HIGH');
        const lowZone = zones.find(z => z.zone_type === 'LOW');
        const zoneGroup = zones[0];

        TradingLogger.logInfo('FETCHED_ZONE_GROUP', { zone_group_id: zoneGroupId, symbol_id: zoneGroup.symbol_id });

        // 2. Fetch Active Trading Session to accurately identify user and strategy instance
        const clientToUse = this.supabase.getServiceRoleClient()!;
        const { data: sessionData, error: sessionError } = await clientToUse
            .from('trading_sessions')
            .select('user_id, strategy_instance_id')
            .eq('id', sessionId)
            .single();

        if (sessionError || !sessionData) {
            TradingLogger.logStepError('EXECUTION_PRECOMPUTE_FAILED', new Error(`Trading session not found for id ${sessionId}`), { session_id: sessionId });
            throw new BadRequestException(`Trading session ${sessionId} not found`);
        }

        // 2.1 Fetch Specific Strategy Instance tied to this session
        const { data: strategy, error: strategyError } = await clientToUse
            .from('strategy_instances')
            .select('*')
            .eq('id', sessionData.strategy_instance_id)
            .single();

        if (strategyError || !strategy) {
            TradingLogger.logStepError('EXECUTION_PRECOMPUTE_FAILED', new Error('Strategy instance not found'), { strategy_instance_id: sessionData.strategy_instance_id });
            throw new BadRequestException('Strategy instance not found');
        }

        TradingLogger.logInfo('FETCHED_STRATEGY', { strategy_id: strategy.id, symbol_id: zoneGroup.symbol_id });
        const lotSizePerTrade = strategy.config?.lots_per_trade || 1;

        // Fetch User Profile for Dhan Client ID using the session's user_id
        const { data: profile, error: profileError } = await clientToUse
            .from('profiles')
            .select('dhan_client_id')
            .eq('id', sessionData.user_id)
            .single();

        if (profileError || !profile?.dhan_client_id) {
            TradingLogger.logStepError('EXECUTION_PRECOMPUTE_FAILED', new Error('User profile not found or Missing Dhan Client ID'), { user_id: sessionData.user_id });
            throw new BadRequestException('User profile not found or Missing Dhan Client ID');
        }
        const dhanClientId = profile.dhan_client_id;
        TradingLogger.logInfo('FETCHED_DHAN_CLIENT', { dhan_client_id: dhanClientId });

        // 2.5 Fetch Risk Reward Ratio from Strategy
        const { data: strategyConfig, error: strategyConfigError } = await clientToUse
            .from('strategies')
            .select('risk_reward_ratio')
            .eq('id', strategy.strategy_id)
            .single();
            
        const riskRewardRatio = strategyConfig?.risk_reward_ratio || 2; // Default to 2 if not found

        // 3. Fetch Strike Selections (contains the required CE/PE strike IDs and their calculated SLs)
        const { data: strikeSelections, error: strikeError } = await this.supabase.getServiceRoleClient()!
            .from('strike_selections')
            .select(`
                *,
                option_contract:option_contract_id (*)
            `)
            .eq('zone_group_id', zoneGroupId);

        if (strikeError || !strikeSelections || strikeSelections.length === 0) {
            TradingLogger.logStepError('EXECUTION_PRECOMPUTE_FAILED', new Error('Missing strike selections for this zone group'), { zone_group_id: zoneGroupId });
            this.logger.error(`Failed to fetch strike selections: ${strikeError?.message}`);
            throw new BadRequestException('Missing strike selections for this zone group');
        }

        const highSelection = strikeSelections.find(s => s.breakout_side === 'HIGH');
        const lowSelection = strikeSelections.find(s => s.breakout_side === 'LOW');

        if (!highSelection || !lowSelection) {
            TradingLogger.logStepError('EXECUTION_PRECOMPUTE_FAILED', new Error('Incomplete strike selections retrieved (requires HIGH/LOW)'), { zone_group_id: zoneGroupId });
            throw new BadRequestException('Incomplete strike selections retrieved for this zone group (requires both HIGH and LOW)');
        }
        
        TradingLogger.logInfo('VERIFIED_STRIKE_SELECTIONS', { ce_contract: highSelection.option_contract_id, pe_contract: lowSelection.option_contract_id });

        // 4. Fetch SL Prices from zone_sl_levels
        const { data: slLevels, error: slError } = await this.supabase.getServiceRoleClient()!
            .from('zone_sl_levels')
            .select('*')
            .eq('zone_group_id', zoneGroupId);

        if (slError) {
            this.logger.warn(`Failed to fetch SL levels for zone_group_id ${zoneGroupId}: ${slError.message}`);
        } else {
            TradingLogger.logInfo('FETCHED_SL_LEVELS', { parsed_levels: slLevels?.length || 0 });
        }

        const getSlPrice = (contractId: string) => {
            const level = slLevels?.find(l => l.option_contract_id === contractId);
            return level?.sl_price || 0;
        };

        // 5. Calculate Quantities & Build Plans
        // HIGH Breakout -> CE Trade (buying the Call Option)
        const highContract = highSelection.option_contract;
        const highQuantity = lotSizePerTrade * (highContract?.lot_size || 1);
        
        const highPlan: ExecutionPlan = {
            zone_group_id: zoneGroupId,
            strategy_instance_id: strategy.id,
            option_contract_id: highSelection.option_contract_id,
            breakout_side: 'HIGH',
            option_type: 'CE',
            security_id: highContract?.security_id || '',
            exchange_segment: highContract?.exchange_segment || 'NSE_FNO',
            quantity: highQuantity,
            sl_price: getSlPrice(highSelection.option_contract_id),
            capital_used: 0, // Fill accurately if premium is known at precompute time, else 0
            transaction_type: strategy.transaction_type , 
            order_type: strategy.order_type,
            dhan_client_id: dhanClientId,
            computed_at: new Date().toISOString(),
            spot_zone_high: highZone?.high ?? highZone?.low ?? 0,
            spot_zone_low: lowZone?.low ?? lowZone?.high ?? 0,
            risk_reward_ratio: riskRewardRatio
        };

        // LOW Breakout -> PE Trade (buying the Put Option)
        const lowContract = lowSelection.option_contract;
        const lowQuantity = lotSizePerTrade * (lowContract?.lot_size || 1);

        const lowPlan: ExecutionPlan = {
            zone_group_id: zoneGroupId,
            strategy_instance_id: strategy.id,
            option_contract_id: lowSelection.option_contract_id,
            breakout_side: 'LOW',
            option_type: 'PE',
            security_id: lowContract?.security_id || '',
            exchange_segment: lowContract?.exchange_segment || 'NSE_FNO',
            quantity: lowQuantity,
            sl_price: getSlPrice(lowSelection.option_contract_id),
            capital_used: 0,
            transaction_type: strategy.transaction_type, 
            order_type: strategy.order_type,
            dhan_client_id: dhanClientId,
            computed_at: new Date().toISOString(),
            spot_zone_high: highZone?.high ?? highZone?.low ?? 0,
            spot_zone_low: lowZone?.low ?? lowZone?.high ?? 0,
            risk_reward_ratio: riskRewardRatio
        };

        // 5. Store Execution Plans in Redis
        const redisKey = `execution_plan:${zoneGroupId}`;
        const payload = {
            high_breakout: highPlan,
            low_breakout: lowPlan
        };

        // Store with 24 hours TTL (86400 seconds)
        await this.redisService.set(redisKey, payload, 86400);

        TradingLogger.logStepSuccess('EXECUTION_PRECOMPUTE_COMPLETED', { zone_group_id: zoneGroupId, redis_key: redisKey });
        TradingLogger.logInfo('HIGH_PLAN_CREATED', { zone_group_id: zoneGroupId, contract_id: highPlan.option_contract_id, quantity: highPlan.quantity });
        TradingLogger.logInfo('LOW_PLAN_CREATED', { zone_group_id: zoneGroupId, contract_id: lowPlan.option_contract_id, quantity: lowPlan.quantity });

        this.logger.log(`Execution plan prepared for zone_group_id: ${zoneGroupId}`);
        this.logger.log(` > HIGH Plan: Contract ${highPlan.option_contract_id}, QTY ${highPlan.quantity}`);
        this.logger.log(` > LOW Plan: Contract ${lowPlan.option_contract_id}, QTY ${lowPlan.quantity}`);

        return {
            success: true,
            redis_key: redisKey
        };
    }
}
