import { Injectable, Logger } from '@nestjs/common';
import { ExecutionProvider } from './execution-provider.interface.js';
import { ActiveTrade, ExitReason } from '../types/trade-monitor.types.js';
import { TradingLogger } from '../../common/logger/trading.logger.js';

@Injectable()
export class MockExecutionService implements ExecutionProvider {
    private readonly logger = new Logger(MockExecutionService.name);

    async executeExit(trade: ActiveTrade, reason: ExitReason, price: number): Promise<boolean> {
        this.logger.log(`[MOCK EXECUTION] Exiting trade ${trade.tradeId} due to ${reason} at mock price ${price}`);
        TradingLogger.logStepSuccess('MOCK_EXIT_EXECUTED', { 
            tradeId: trade.tradeId, 
            reason, 
            price 
        });
        // In mock mode, execution always succeeds instantly. The DB updates happen independently.
        return true;
    }
}
