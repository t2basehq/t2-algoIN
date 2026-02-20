export enum EngineState {
    IDLE = 'IDLE',
    BREAKOUT_DETECTED = 'BREAKOUT_DETECTED'
}

export type BofConfig = {
    zoneHigh?: number;
    zoneLow?: number;
    bufferPercent: number; // e.g. 0.001
};
