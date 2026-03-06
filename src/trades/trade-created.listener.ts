import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { TradeMonitorService } from './trade-monitor.service.js';
import { ActiveTrade } from './types/trade-monitor.types.js';

@Injectable()
export class TradeCreatedListener {
    private readonly logger = new Logger(TradeCreatedListener.name);

    constructor(private readonly monitorService: TradeMonitorService) {}

    @OnEvent('TRADE_CREATED')
    handleTradeCreated(payload: any) {
        this.logger.log(`[Trade Listener] Captured TRADE_CREATED event for Trade ${payload.tradeId}. Registering into Monitor.`);
        this.monitorService.registerTrade(payload as ActiveTrade);
    }
}
