/**
 * Session Lifecycle Events and States
 */

// --- States ---
export const SessionState = {
    INITIAL: 'INITIAL',
    ZONE_FOUND: 'ZONE_FOUND',
    STRIKE_SELECTED: 'STRIKE_SELECTED',
    PREMIUM_FETCHED: 'PREMIUM_FETCHED',
    SL_CALCULATED: 'SL_CALCULATED',
    EXECUTION_PRECOMPUTED: 'EXECUTION_PRECOMPUTED',
    WAITING_BREAKOUT: 'WAITING_BREAKOUT',
    BREAKOUT_DETECTED: 'BREAKOUT_DETECTED',
    TRADE_ACTIVE: 'TRADE_ACTIVE',
    SESSION_DECISION: 'SESSION_DECISION',
    SEARCH_NEW_ZONE: 'SEARCH_NEW_ZONE',
    FAILED: 'FAILED',
} as const;

export type SessionStateType = typeof SessionState[keyof typeof SessionState];


// --- Events ---
export const SessionEvents = {
    SESSION_STARTED: 'SESSION_STARTED',
    CANDLES_SYNCED: 'CANDLES_SYNCED',
    ZONE_FOUND: 'ZONE_FOUND',
    STRIKE_SELECTED: 'STRIKE_SELECTED',
    PREMIUM_FETCHED: 'PREMIUM_FETCHED',
    SL_CALCULATED: 'SL_CALCULATED',
    EXECUTION_PRECOMPUTED: 'EXECUTION_PRECOMPUTED',
    SUBSCRIBE_MARKET_DATA: 'SUBSCRIBE_MARKET_DATA',
    ENGINE_READY: 'ENGINE_READY',
    BREAKOUT_DETECTED: 'BREAKOUT_DETECTED',
    TRADE_EXIT: 'TRADE_EXIT',
} as const;

export type SessionEventType = typeof SessionEvents[keyof typeof SessionEvents];

// --- Engine Events (Execution Layer) ---
export const EngineEvents = {
    BREAKOUT_DETECTED: 'ENGINE_BREAKOUT_DETECTED',
    REARM_BREAKOUT_ENGINE: 'REARM_BREAKOUT_ENGINE',
} as const;

export type EngineEventType = typeof EngineEvents[keyof typeof EngineEvents];


// --- Event Payloads ---

export interface SessionStartedEvent {
    sessionId: string;
    symbolId: string;
}

export interface CandlesSyncedEvent {
    sessionId: string;
    symbolId: string;
}

export interface ZoneFoundEvent {
    sessionId: string;
    symbolId: string;
    zoneGroupId: string;
}

export interface StrikeSelectedEvent {
    sessionId: string;
    symbolId: string;
    zoneGroupId: string;
    // CE and PE option IDs selected
    ceOptionId: string;
    peOptionId: string;
}

export interface PremiumFetchedEvent {
    sessionId: string;
    symbolId: string;
    zoneGroupId: string;
    ceOptionId: string;
    peOptionId: string;
}

export interface SlCalculatedEvent {
    sessionId: string;
    symbolId: string;
    zoneGroupId: string;
}

export interface ExecutionPrecomputedEvent {
    sessionId: string;
    symbolId: string;
    zoneGroupId: string;
}

export interface BreakoutDetectedEvent {
    sessionId: string;
    symbolId: string;
    zoneGroupId: string;
    breakoutType: 'BULLISH' | 'BEARISH';
    breakoutCandle: any;
}

export interface SubscribeMarketDataEvent {
    session_id: string;
    strategy_instance_id: string;
    zone_group_id: string;
}

export interface EngineBreakoutDetectedPayload {
    strategy_instance_id: string;
    zone_group_id: string;
    breakout_side: 'HIGH' | 'LOW';
    spot_price?: number;
    timestamp?: string;
}

export interface RearmBreakoutEngineEvent {
    sessionId: string;
    zoneGroupId: string;
}

export interface TradeExitEvent {
    tradeId: string;
    sessionId: string;
    strategyInstanceId: string;
    zoneGroupId: string;
    reason: 'TARGET' | 'STOP_LOSS';
}

