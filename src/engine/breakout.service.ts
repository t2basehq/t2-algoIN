import { Injectable, Logger, BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { CreateBreakoutDto } from './dto/create-breakout.dto.js';
import { EngineBreakoutDetectedPayload } from '../sessions/session.events.js';
import { SupabaseService } from '../services/supabase.service.js';
import { RedisService } from '../redis/redis.service.js';
import { TickStreamService } from '../services/tick-stream.service.js';
import { TradingLogger } from '../common/logger/trading.logger.js';
import { EngineGateway } from '../websocket/engine.gateway.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BreakoutLockManager } from './breakout-lock.manager.js';
import { TradeCountLimiter } from './trade-count.limiter.js';
import { ZoneValidityChecker } from './zone-validity.checker.js';
import { ReverseBreakoutLogic } from './reverse-breakout.logic.js';
import { ZoneLifecycleService } from '../zones/zone-lifecycle.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { timeExitQueue } from '../queues/time-exit.queue.js';

@Injectable()
export class BreakoutService {
  private readonly logger = new Logger(BreakoutService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly redis: RedisService,
    private readonly engineGateway: EngineGateway,
    private readonly tickStreamService: TickStreamService,
    private readonly eventEmitter: EventEmitter2,
    private readonly breakoutLockManager: BreakoutLockManager,
    private readonly tradeCountLimiter: TradeCountLimiter,
    private readonly zoneValidityChecker: ZoneValidityChecker,
    private readonly reverseBreakoutLogic: ReverseBreakoutLogic,
    private readonly zoneLifecycleService: ZoneLifecycleService,
    private readonly notificationService: NotificationService
  ) { }

  async handleBreakout(dto: EngineBreakoutDetectedPayload) {

    const startTime = performance.now();
    TradingLogger.logStepStart('BREAKOUT_EXECUTION_STARTED', { strategy_instance_id: dto.strategy_instance_id, side: dto.breakout_side });
    this.logger.log(`[BREAKOUT EVENT] Received: ${JSON.stringify(dto)}`);
    let dbLockAcquired = false;

    try {
      const client = this.supabaseService.getAdminClient();
      if (!client) {
        throw new InternalServerErrorException('Database client not available');
      }

      // Step 1: Validation Query
      const { data: strategyData, error: strategyError } = await client
        .from('strategy_instances')
        .select(`
           id, status, state, morning_start_time, morning_end_time,
           afternoon_start_time, afternoon_end_time, session_close_time,
           ignore_time_rules, mode, user_id, symbol_id, strategy_id
        `)
        .eq('id', dto.strategy_instance_id)
        .single();

      if (strategyError || !strategyData) {
        this.logger.warn(`Strategy instance ${dto.strategy_instance_id} not found: ${strategyError?.message}`);
        throw new BadRequestException('Strategy not found');
      }

      let maxDurationMinutes = 120; // default 2 hours
      if (strategyData.strategy_id) {
        const { data: stratTempl } = await client
          .from('strategies')
          .select('max_duration_minutes')
          .eq('id', strategyData.strategy_id)
          .single();
        if (stratTempl?.max_duration_minutes) {
          maxDurationMinutes = stratTempl.max_duration_minutes;
        }
      }

      // Step 1.5: Fetch Active Trading Session
      const { data: sessionData, error: sessionError } = await client
        .from('trading_sessions')
        .select('id, status')
        .eq('user_id', strategyData.user_id)
        .eq('strategy_instance_id', dto.strategy_instance_id)
        .eq('status', 'ACTIVE')
        .limit(1)
        .single();

      if (sessionError && sessionError.code !== 'PGRST116') {
        this.logger.error(`Error fetching trading session: ${sessionError.message}`);
      }

      const strategy = {
        strategy_instance_id: strategyData.id,
        strategy_state: strategyData.state,
        strategy_status: strategyData.status,
        morning_start_time: strategyData.morning_start_time,
        morning_end_time: strategyData.morning_end_time,
        afternoon_start_time: strategyData.afternoon_start_time,
        afternoon_end_time: strategyData.afternoon_end_time,
        session_close_time: strategyData.session_close_time,
        ignore_time_rules: strategyData.ignore_time_rules,
        strategy_mode: strategyData.mode,
        trading_session_id: sessionData?.id,
        session_status: sessionData?.status
      };


      if (strategy.strategy_state !== 'RUNNING') {
        this.logger.warn(`Strategy ${dto.strategy_instance_id} state is ${strategy.strategy_state}, discarding.`);
        throw new BadRequestException('Strategy not running');
      }

      if (strategy.session_status !== 'ACTIVE') {
        this.logger.warn(`Session status is ${strategy.session_status}, discarding.`);
        throw new BadRequestException('Session inactive');
      }

      // Step 2: Time Window Validation
      if (!strategy.ignore_time_rules) {
        const now = new Date();
        const currentHours = now.getHours();
        const currentMinutes = now.getMinutes();
        const currentTimeInt = currentHours * 100 + currentMinutes; // e.g. 10:30 -> 1030

        // Parse "HH:mm" strings
        const p = (timeStr: string) => parseInt(timeStr.replace(':', ''), 10);

        const mStart = p(strategy.morning_start_time);
        const mEnd = p(strategy.morning_end_time);
        const aStart = p(strategy.afternoon_start_time);
        const aEnd = p(strategy.afternoon_end_time);

        const isMorning = currentTimeInt >= mStart && currentTimeInt <= mEnd;
        const isAfternoon = currentTimeInt >= aStart && currentTimeInt <= aEnd;

        if (!isMorning && !isAfternoon) {
          this.logger.warn(`Breakout rejected outside valid time windows. Current: ${currentTimeInt}`);
          throw new BadRequestException('Outside trading hours');
        }
      }

      // Step 2.5: Active Zone Guard
      const { data: specificZone, error: zoneFetchError } = await client
        .from('zones')
        .select('is_active')
        .eq('zone_group_id', dto.zone_group_id)
        .eq('zone_type', dto.breakout_side)
        .single();

      if (zoneFetchError || !specificZone) {
        throw new BadRequestException('Zone configuration missing or invalid for this breakout side');
      }

      if (!specificZone.is_active) {
        this.logger.warn(`[BreakoutService] Zone already consumed. Skipping trade.`);
        return { message: 'Zone already consumed' };
      }

      // Step 3: Check Active Trade
      const { data: activeTradeData, error: activeTradeError } = await client
        .from('trades')
        .select('id')
        .eq('strategy_instance_id', dto.strategy_instance_id)
        .eq('status', 'ACTIVE')
        .limit(1);

      if (activeTradeData && activeTradeData.length > 0) {
        this.logger.warn(`Trade already active for strategy ${dto.strategy_instance_id}. Ignoring.`);
        return { message: 'Trade already active' };
      }

      // Step 3.1: Zone Lifecycle Checks
      const isZoneValid = await this.zoneValidityChecker.isZoneValid(dto.zone_group_id, dto.strategy_instance_id);
      if (!isZoneValid) {
        this.logger.warn(`Zone ${dto.zone_group_id} is not valid for breakout.`);
        throw new BadRequestException('Zone invalid or expired');
      }

      const isCountAllowed = await this.tradeCountLimiter.isTradeAllowed(dto.zone_group_id);
      if (!isCountAllowed) {
        this.logger.warn(`Zone ${dto.zone_group_id} max trade limit reached.`);
        throw new BadRequestException('Zone max trades reached');
      }

      const isReverseAllowed = await this.reverseBreakoutLogic.isBreakoutAllowed(dto.zone_group_id, dto.breakout_side);
      if (!isReverseAllowed) {
        this.logger.warn(`Zone ${dto.zone_group_id} reverse breakout logic rejected side ${dto.breakout_side}.`);
        throw new BadRequestException('Invalid breakout side logic');
      }

      // Step 3.2: Database Lock for Trade Creation
      dbLockAcquired = await this.breakoutLockManager.acquireLock(dto.zone_group_id);
      if (!dbLockAcquired) {
        this.logger.warn(`Zone ${dto.zone_group_id} is locked by another process.`);
        return { message: 'Zone locked' };
      }

      // Step 4: Fetch Execution Plan From Redis
      const planKey = `execution_plan:${dto.zone_group_id}`;

      const executionPlanRaw = await this.redis.get(planKey);

      if (!executionPlanRaw) {
        this.logger.error(`Execution plan not found in Redis: ${planKey}`);
        throw new BadRequestException('Execution plan missing');
      }

      const executionPlan = dto.breakout_side === 'HIGH'
        ? executionPlanRaw.high_breakout
        : executionPlanRaw.low_breakout;

      if (!executionPlan) {
        this.logger.error(`Execution plan missing for side ${dto.breakout_side} in key ${planKey}`);
        throw new BadRequestException('Execution plan incomplete');
      }

      this.logger.log(`[EXECUTION PLAN FETCHED] ${JSON.stringify(executionPlan)}`);

      // Using option contract security id specifically for premium
      const optionSecurityIdStr = String(executionPlan.security_id);

      this.logger.log(`[PREMIUM RESOLUTION] Starting premium price lookup | strategy_instance_id=${dto.strategy_instance_id} | zone_group_id=${dto.zone_group_id} | option_security_id=${optionSecurityIdStr} | breakout_side=${dto.breakout_side}`);
      await TradingLogger.logLifecycle(
        client,
        strategy.trading_session_id,
        'PREMIUM_RESOLUTION_STARTED',
        'INFO',
        `Starting premium resolution lookup for ${dto.breakout_side} breakout`,
        { optionContractId: executionPlan.option_contract_id }
      );

      // Step 5: Redis Trade Lock
      // Step 5: Validate Stop Loss (SL) Before Execution
      if (!executionPlan.sl_price) {
        this.logger.error(`[TRADE BLOCKED] Stop Loss not computed. zone_group_id=${executionPlan.zone_group_id}`);
        throw new Error('SL_NOT_COMPUTED');
      }

      if (executionPlan.sl_price <= 0) {
        this.logger.error(`[TRADE BLOCKED] Invalid SL value (${executionPlan.sl_price}). zone_group_id=${executionPlan.zone_group_id}`);
        throw new Error('INVALID_SL_VALUE');
      }

      // Step 6: Redis Trade Lock
      const lockKey = `trade_lock:${dto.strategy_instance_id}`;
      const lockAcquired = await this.redis.getClient().set(lockKey, 'true', 'EX', 5, 'NX');

      if (!lockAcquired) {
        TradingLogger.logStepSuccess('BREAKOUT_EXECUTION_BYPASSED', { strategy_instance_id: dto.strategy_instance_id, reason: 'Duplicate event blocked by lock' });
        this.logger.warn(`Redis lock exists for ${dto.strategy_instance_id}. Duplicate event blocked.`);
        return { message: 'Duplicate event blocked by lock' };
      }

      // Step 6: Strict Premium Cache Resolution
      let premium: number | undefined | null = undefined;
      let priceSource = 'NONE';

      if (!executionPlan.security_id) {
        throw new BadRequestException('Execution plan missing security_id for option');
      }

      // Attempt 1: Memory Cache
      premium = this.tickStreamService.getPriceFromMemory(optionSecurityIdStr);

      if (premium !== undefined && premium !== null && premium > 0) {
        priceSource = 'MEMORY_CACHE';
        this.logger.log(`[PREMIUM CACHE HIT] option_security_id=${optionSecurityIdStr} price=${premium}`);
      } else {
        // Attempt 2: Redis Fallback
        this.logger.log(`[PREMIUM CACHE MISS] Attempting Redis fallback for option_security_id=${optionSecurityIdStr}`);

        const priceKey = `price:${optionSecurityIdStr}`;
        const priceStr = await this.redis.get(priceKey);
        if (priceStr && priceStr.ltp) {
          premium = priceStr.ltp;
          priceSource = 'REDIS_CACHE';
          this.logger.log(`[PREMIUM REDIS HIT] option_security_id=${optionSecurityIdStr} price=${premium}`);
        } else {
          this.logger.log(`[PREMIUM REDIS MISS] option_security_id=${optionSecurityIdStr}`);
        }
      }

      // Fail-Fast: Strict Condition
      if (premium === undefined || premium === null || premium <= 0) {
        this.logger.error(`[PREMIUM RESOLUTION FAILED] option_security_id=${optionSecurityIdStr} zone_group_id=${dto.zone_group_id} strategy_instance_id=${dto.strategy_instance_id}`);

        await TradingLogger.logLifecycle(
          client,
          strategy.trading_session_id,
          'PREMIUM_RESOLUTION_FAILED',
          'ERROR',
          `Premium price unavailable for execution. Failing fast.`,
          { optionContractId: executionPlan.option_contract_id }
        );

        throw new Error("Premium price unavailable for execution");
      }

      const resolvedEntryPrice = premium;
      this.logger.log(`[PREMIUM CAPTURED] entry_price=${resolvedEntryPrice} option_security_id=${optionSecurityIdStr}`);

      await TradingLogger.logLifecycle(
        client,
        strategy.trading_session_id,
        'PREMIUM_ENTRY_CAPTURED',
        'SUCCESS',
        `Premium ${resolvedEntryPrice} fetched natively from real-time cache prior to entry.`,
        { optionContractId: executionPlan.option_contract_id }
      );

      // Step 7: Calculate Risk and Target
      const spotZoneHigh = executionPlan.spot_zone_high || 0;
      const spotZoneLow = executionPlan.spot_zone_low || 0;

      // Use the exact zone price instead of the trigger threshold for trade analytics
      const spotEntry = dto.breakout_side === 'HIGH' ? spotZoneHigh : spotZoneLow;

      const rrRatio = executionPlan.risk_reward_ratio || 2;

      let riskPoints = 0;
      let spotTarget = 0;

      if (spotEntry > 0) {
        if (dto.breakout_side === 'HIGH') {
          riskPoints = spotEntry - spotZoneLow;
          spotTarget = spotEntry + (riskPoints * rrRatio);
        } else if (dto.breakout_side === 'LOW') {
          riskPoints = spotZoneHigh - spotEntry;
          spotTarget = spotEntry - (riskPoints * rrRatio);
        }
      }

      // Format safely to 2 decimals
      riskPoints = Number(riskPoints.toFixed(2));
      spotTarget = Number(spotTarget.toFixed(2));

      // Step 7.5: Calculate Premium Risk and Validate Limit
      const premiumRisk = Number((resolvedEntryPrice - executionPlan.sl_price).toFixed(2));
      this.logger.log(`[Premium Risk] Entry=${resolvedEntryPrice} SL=${executionPlan.sl_price} Risk=${premiumRisk}`);

      await TradingLogger.logLifecycle(
        client,
        strategy.trading_session_id,
        'PREMIUM_RISK_CALCULATED',
        'INFO',
        `Premium Risk calculated as ${premiumRisk} (Entry: ${resolvedEntryPrice}, SL: ${executionPlan.sl_price})`
      );

      const { data: parentStrategy } = await client
        .from('strategies')
        .select('sl_limit_premium')
        .eq('id', strategyData.strategy_id)
        .single();

      if (parentStrategy && parentStrategy.sl_limit_premium !== null) {
        if (premiumRisk > parentStrategy.sl_limit_premium) {
          const msg = `[Premium Risk Reject] Risk ${premiumRisk} exceeds allowed ${parentStrategy.sl_limit_premium}`;
          this.logger.warn(msg);

          await TradingLogger.logLifecycle(
            client,
            strategy.trading_session_id,
            'TRADE_REJECTED_RISK_LIMIT',
            'WARN',
            msg,
            { optionContractId: executionPlan.option_contract_id }
          );

          // Throw exception to release lock and abort trade creation
          throw new BadRequestException('Trade rejected due to premium risk limit');
        } else {
          await TradingLogger.logLifecycle(
            client,
            strategy.trading_session_id,
            'PREMIUM_RISK_VALIDATED',
            'SUCCESS',
            `Risk ${premiumRisk} is within allowed limit ${parentStrategy.sl_limit_premium}`
          );
        }
      }

      // Step 8: Create Trade Record
      this.logger.log(`[TRADE EXECUTION READY] strategy_instance_id=${dto.strategy_instance_id} zone_group_id=${dto.zone_group_id} contract_id=${executionPlan.option_contract_id} entry_price=${resolvedEntryPrice} sl_price=${executionPlan.sl_price} quantity=${executionPlan.quantity} risk_points=${riskPoints} target=${spotTarget} premium_risk=${premiumRisk}`);

      // Step 7: Create Trade Record
      if (!executionPlan.sl_price) {
        throw new Error("TRADE_INSERT_BLOCKED_SL_MISSING");
      }
      const { data: insertTradeData, error: insertTradeError } = await client
        .from('trades')
        .insert([{
          trading_session_id: strategy.trading_session_id,
          strategy_instance_id: dto.strategy_instance_id,
          zone_group_id: dto.zone_group_id,
          option_contract_id: executionPlan.option_contract_id,
          breakout_side: dto.breakout_side,
          option_type: executionPlan.option_type,
          quantity: executionPlan.quantity,
          sl_price: executionPlan.sl_price,
          capital_used: executionPlan.capital_used,
          entry_price: resolvedEntryPrice, // Set resolved price immediately
          premium_risk: premiumRisk,
          spot_entry: spotEntry,
          spot_target: spotTarget,
          risk_points: riskPoints,
          risk_reward_ratio: rrRatio,
          status: 'PENDING'
        }])
        .select('id')
        .single();

      if (insertTradeError || !insertTradeData) {
        TradingLogger.logStepError('TRADE_CREATION_FAILED', insertTradeError, { strategy_instance_id: dto.strategy_instance_id });
        this.logger.error(`Error inserting trade: ${insertTradeError?.message}`);
        throw new InternalServerErrorException('Failed to create trade');
      }

      const tradeId = insertTradeData.id;
      TradingLogger.logStepSuccess('TRADE_CREATED', { trade_id: tradeId, contract_id: executionPlan.option_contract_id, quantity: executionPlan.quantity });
      this.logger.log(`[TRADE CREATED] Trade ID: ${tradeId}`);

      // Step 8.5: Generate Correlation ID & Dhan Request Body
      const correlationId = `trade_${tradeId}`;

      const dhanRequestBody = {
        dhanClientId: executionPlan.dhan_client_id,
        correlationId: correlationId,
        transactionType: executionPlan.transaction_type,
        exchangeSegment: executionPlan.exchange_segment || 'NSE_FNO',
        productType: 'INTRADAY',
        orderType: executionPlan.order_type || 'MARKET',
        securityId: String(executionPlan.security_id),
        quantity: executionPlan.quantity,
        stopLossPrice: executionPlan.sl_price
      };

      this.logger.log(`[OrderPayload] Dhan order payload generated correlationId=${correlationId}`);

      await TradingLogger.logLifecycle(
        client,
        strategy.trading_session_id,
        "DHAN_ORDER_PAYLOAD_CREATED",
        'INFO',
        `Dhan order payload formulated internally.`,
        {
          correlation_id: correlationId,
          security_id: executionPlan.security_id,
          quantity: executionPlan.quantity
        } as any
      );

      await client
        .from('trades')
        .update({ correlation_id: correlationId, dhan_request_body: dhanRequestBody })
        .eq('id', tradeId);

      this.logger.log(`[UPDATE] Set correlationId: ${correlationId}`);

      // Schedule BullMQ Time Exit Job (Right after trade created)
      const delayMs = maxDurationMinutes * 60 * 1000;
      const maxExitTime = new Date(Date.now() + delayMs).toISOString();

      await client
        .from('trades')
        .update({ max_exit_time: maxExitTime })
        .eq('id', tradeId);

      try {
        await timeExitQueue.add(
          "time-exit",
          { tradeId: tradeId },
          {
            delay: delayMs,
            jobId: `time-exit-${tradeId}`
          }
        );
        this.logger.log(`[TIME EXIT SCHEDULED] Job time-exit-${tradeId} scheduled for trade ${tradeId} at ${maxExitTime}`);
      } catch (jobErr) {
        this.logger.error(`Failed to schedule time-exit job for trade ${tradeId}`, jobErr);
      }

      // ⚡ Notification: BREAKOUT_DETECTED — fired immediately after breakout is confirmed and trade created
      try {
        const userSession = await client.from('trading_sessions').select('user_id').eq('id', strategy.trading_session_id).single();
        if (userSession?.data?.user_id) {
          const symbolData = await client.from('symbols').select('symbol').eq('id', strategyData.symbol_id).single();
          const friendlySymbol = symbolData?.data?.symbol || strategyData.symbol_id;

          this.notificationService.enqueueNotification({
            event_type: 'BREAKOUT_DETECTED',
            level: 'INFO',
            message: `${dto.breakout_side} breakout detected for ${friendlySymbol}`,
            userId: userSession.data.user_id,
            metadata: {
              symbol: friendlySymbol,
              side: dto.breakout_side,
              spot_price: resolvedEntryPrice
            }
          }).catch(() => {});
        }
      } catch (notifyErr) {
        this.logger.warn(`Failed to send BREAKOUT_DETECTED notification for trade ${tradeId}`);
      }

      // Step 8.0: Update Zones table to save exact breakout time
      try {
        const currentTimeStr = new Date().toISOString();
        const { error: zoneUpdateError } = await client
          .from('zones')
          .update({ breakout_time: currentTimeStr })
          .eq('zone_group_id', dto.zone_group_id)
          .eq('zone_type', dto.breakout_side)
          .is('breakout_time', null);

        if (zoneUpdateError) {
          this.logger.error(`[ZoneLifecycle] Failed to record breakout time for zone_group_id=${dto.zone_group_id}, zone_type=${dto.breakout_side}: ${zoneUpdateError.message}`);
        } else {
          this.logger.log(`[ZoneLifecycle] Breakout time recorded for zone_group_id=${dto.zone_group_id}, zone_type=${dto.breakout_side}`);

          await TradingLogger.logLifecycle(
            client,
            strategy.trading_session_id,
            'ZONE_BREAKOUT_TIME_RECORDED',
            'INFO',
            `Breakout time effectively recorded at ${currentTimeStr}`,
            { zoneGroupId: dto.zone_group_id }
          );
        }
      } catch (zoneErr: any) {
        this.logger.error(`[ZoneLifecycle] Exception recording breakout time: ${zoneErr.message}`);
      }

      // Step 8.1 Increment trade count
      await this.zoneLifecycleService.incrementTradeCountAndSetFirstSide(dto.zone_group_id, dto.breakout_side);

      // Fetch symbol security_id for explicit spot map tracking
      const { data: symbolData } = await client.from('symbols').select('security_id').eq('id', strategyData.symbol_id).single();
      const spotSecurityId = symbolData?.security_id || 'UNKNOWN';

      // Emit Internal Event for Trade Monitoring Engine
      this.eventEmitter.emit('TRADE_CREATED', {
        tradeId,
        tradingSessionId: strategy.trading_session_id,
        spotSecurityId: String(spotSecurityId),
        optionSecurityId: String(executionPlan.security_id), // The option security_id
        entryPremium: resolvedEntryPrice,
        stopLossPremium: executionPlan.sl_price,
        spotEntry,
        spotTarget,
        quantity: executionPlan.quantity,
        optionType: executionPlan.option_type,
        transactionType: executionPlan.transaction_type,
        dhanClientId: executionPlan.dhan_client_id
      });

      // Insert Audit Log for Trade Creation
      const tradeAuditLog = {
        trading_session_id: strategy.trading_session_id,
        zone_group_id: dto.zone_group_id,
        option_contract_id: executionPlan.option_contract_id,
        level: 'SUCCESS' as any,
        event_type: 'TRADE_CREATED',
        message: `Engine successfully executed ${dto.breakout_side} breakout trade.`,
        context: {
          tradeId,
          quantity: executionPlan.quantity,
          sl_price: executionPlan.sl_price,
          entry_price: resolvedEntryPrice,
          price_source: priceSource
        }
      };

      await client.from('audit_logs').insert(tradeAuditLog);
      await TradingLogger.logLifecycle(
        client,
        strategy.trading_session_id,
        'TRADE_CREATED',
        'SUCCESS',
        `Trade record successfully created in DB.`,
        { tradeId, optionContractId: executionPlan.option_contract_id }
      );

      if (strategy.trading_session_id) {
        this.engineGateway.broadcastToSession(strategy.trading_session_id, 'audit_log', tradeAuditLog);
        this.engineGateway.broadcastToSession(strategy.trading_session_id, 'trade_created', {
          tradeId,
          contract_id: executionPlan.option_contract_id,
          quantity: executionPlan.quantity,
          side: dto.breakout_side,
          timestamp: new Date().toISOString()
        });
      }

      // Step 9: Execute Order
      if (!executionPlan.sl_price) {
        throw new Error("ORDER_BLOCKED_SL_MISSING");
      }

      if (strategy.strategy_mode === 'MOCK') {
        // In mock mode, the price is already resolved and trade defaults to pending/active.
        // We do not need to fetch REDIS again, we already read the price in Step 6.
        this.logger.log(`[ORDER SENT] Strategy Mode: MOCK. Mocking entry at ltp: ${resolvedEntryPrice} via ${priceSource}`);
      } else if (strategy.strategy_mode === 'LIVE') {
        this.logger.log(`[ORDER SENT] Strategy Mode: LIVE. Doing nothing (placeholder).`);
        // for now do nothing
      }

      // Step 9: Update Trade Status
      if (strategy.strategy_mode === 'MOCK' && resolvedEntryPrice !== null) {
        await client
          .from('trades')
          .update({
            entry_time: new Date().toISOString(),
            status: 'ACTIVE'
          })
          .eq('id', tradeId);

        this.logger.log(`[TRADE ACTIVATED] Trade ${tradeId} is now ACTIVE at price ${resolvedEntryPrice}`);
      }

      const endTime = performance.now();
      const latency = Math.round(endTime - startTime);

      TradingLogger.logStepSuccess('BREAKOUT_EXECUTION_COMPLETED', { strategy_instance_id: dto.strategy_instance_id, trade_id: tradeId, latency_ms: latency });
      this.logger.log(`[PERFORMANCE] Execution completed in ${latency}ms`);
      this.logger.log(`[BREAKOUT COMPLETE] Strategy: ${dto.strategy_instance_id} | Side: ${dto.breakout_side} | Latency: ${latency}ms`);

      return {
        message: 'Breakout pending execution',
        tradeId,
        latencyMs: latency
      };

    } catch (error: any) {
      // IMPORTANT: Release lock if an exception occurs mid-execution (after lock is acquired)
      // Since we acquire it before execution plan, and if anything throws later, we must release.
      if (dbLockAcquired && dto.zone_group_id) {
        await this.breakoutLockManager.releaseLock(dto.zone_group_id);
      }

      const endTime = performance.now();
      const latency = Math.round(endTime - startTime);
      TradingLogger.logStepError('BREAKOUT_EXECUTION_FAILED', error, { strategy_instance_id: dto.strategy_instance_id, latency_ms: latency });
      this.logger.error(`[BREAKOUT ERROR] Latency: ${latency}ms | Message: ${error.message}`, error.stack);
      throw error;
    }
  }
}
