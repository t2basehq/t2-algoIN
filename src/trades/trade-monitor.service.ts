import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { ActiveTrade, ExitReason } from './types/trade-monitor.types.js';
import { TradeExitService } from './trade-exit.service.js';
import { TickStreamService } from '../services/tick-stream.service.js';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class TradeMonitorService {
    private readonly logger = new Logger(TradeMonitorService.name);

    // O(1) lookup maps
    private readonly spotMap = new Map<string, ActiveTrade[]>();
    private readonly optionMap = new Map<string, ActiveTrade[]>();

    constructor(
        @Inject(forwardRef(() => TradeExitService))
        private readonly tradeExit: TradeExitService,
        private readonly tickStream: TickStreamService
    ) {}

    /**
     * Registers a new actively running trade for real-time monitoring
     */
    registerTrade(trade: ActiveTrade) {
        // Register in Spot Map (for target hitting)
        if (!this.spotMap.has(trade.spotSecurityId)) {
            this.spotMap.set(trade.spotSecurityId, []);
        }
        this.spotMap.get(trade.spotSecurityId)!.push(trade);

        // Register in Option Map (for stop loss hitting)
        if (!this.optionMap.has(trade.optionSecurityId)) {
            this.optionMap.set(trade.optionSecurityId, []);
        }
        this.optionMap.get(trade.optionSecurityId)!.push(trade);

        this.logger.log(`[TradeMonitor] Register trade\nTradeId=${trade.tradeId}\nSpotWatch=${trade.spotSecurityId}\nOptionWatch=${trade.optionSecurityId}\nTarget=${trade.spotTarget}\nStopLoss=${trade.stopLossPremium}`);
    }

    /**
     * Super fast tick evaluation function
     */
    @OnEvent('MARKET_TICK')
    handleTick(payload: { securityId: string; price: number }) {
        const { securityId, price: currentPrice } = payload;
        
        // Quick short-circuit checking
        if (!this.spotMap.has(securityId) && !this.optionMap.has(securityId)) return;

        // 1. Evaluate Spot Ticks (Targets)
        if (this.spotMap.has(securityId)) {
            const trades = this.spotMap.get(securityId)!;
            const openTradesToKeep: ActiveTrade[] = [];

            for (const trade of trades) {
                // Determine completion based on transaction side.
                // Simplified evaluation - assuming BUY logic for now, or unified if spot targets are pre-calculated accurately
                // By rules:
                // Bullish Breakout (HIGH): target reached if currentPrice >= spotTarget
                // Bearish Breakout (LOW): target reached if currentPrice <= spotTarget
                const isBullish = trade.spotTarget > trade.spotEntry; // A simple heuristic to detect breakout side
                let targetHit = false;
                
                // Detailed debug evaluation log
                this.logger.debug(`[TradeMonitor] Evaluating SPOT Target\nTradeId=${trade.tradeId}\nInstrument=${securityId}\nPrice=${currentPrice}`);

                if (isBullish && currentPrice >= trade.spotTarget) targetHit = true;
                if (!isBullish && currentPrice <= trade.spotTarget) targetHit = true;

                if (targetHit) {
                    this.logger.log(`[TradeMonitor] TARGET HIT\nTradeId=${trade.tradeId}\nSpotPrice=${currentPrice}\nTarget=${trade.spotTarget}`);
                    // Fetch the latest known premium price from the tick stream cache for the exit price
                    const exitPremium = this.tickStream.getPriceFromMemory(trade.optionSecurityId) || trade.entryPremium;
                    this.tradeExit.executeExit(trade, ExitReason.TARGET_HIT, exitPremium);
                } else {
                    openTradesToKeep.push(trade);
                }
            }
            if (openTradesToKeep.length < trades.length) {
                this.spotMap.set(securityId, openTradesToKeep);
            }
        }

        // 2. Evaluate Option Premium Ticks (Stop Loss)
        if (this.optionMap.has(securityId)) {
            const trades = this.optionMap.get(securityId)!;
            const openTradesToKeep: ActiveTrade[] = [];

            for (const trade of trades) {
                // Assuming we are BUYING Options. SL is hit if price drops below stopLossPremium
                this.logger.debug(`[TradeMonitor] Evaluating OPTION Stop Loss\nTradeId=${trade.tradeId}\nInstrument=${securityId}\nPrice=${currentPrice}`);
                
                if (currentPrice <= trade.stopLossPremium) {
                    this.logger.log(`[TradeMonitor] STOP LOSS HIT\nTradeId=${trade.tradeId}\nPremium=${currentPrice}\nStopLoss=${trade.stopLossPremium}`);
                    this.tradeExit.executeExit(trade, ExitReason.STOP_LOSS, currentPrice);
                } else {
                    openTradesToKeep.push(trade);
                }
            }
            if (openTradesToKeep.length < trades.length) {
                this.optionMap.set(securityId, openTradesToKeep);
            }
        }
    }
    @OnEvent('UNREGISTER_TRADE')
    unregisterTrade(tradeId: string) {
        // Remove from both maps
        for (const [secId, trades] of this.spotMap.entries()) {
            this.spotMap.set(secId, trades.filter(t => t.tradeId !== tradeId));
        }
        for (const [secId, trades] of this.optionMap.entries()) {
            this.optionMap.set(secId, trades.filter(t => t.tradeId !== tradeId));
        }
    }
}
