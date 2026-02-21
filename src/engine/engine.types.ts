export enum EngineState {
    IDLE = 'IDLE',
    PRICE_APPROACHING = 'PRICE_APPROACHING',
    BREAKOUT_DETECTED = 'BREAKOUT_DETECTED'
}

export type BofConfig = {
    strategyId?: string; // Links this engine back to the strategy_instances DB row
    zoneHigh?: number;
    zoneLow?: number;
    bufferPercent: number; // e.g. 0.001
    approachDistance?: number; // Distance in points to trigger PRICE_APPROACHING (default: 3)
};
