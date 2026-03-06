import { ActiveTrade, ExitReason } from '../types/trade-monitor.types.js';

export interface ExecutionProvider {
    /**
     * Executes the exit order for a trade.
     * @param trade The active trade details
     * @param reason The reason for the exit
     * @param price The exit price (optional if market order resolves it)
     * @returns boolean true if successfully executed/queued
     */
    executeExit(trade: ActiveTrade, reason: ExitReason, price: number): Promise<boolean>;
}
