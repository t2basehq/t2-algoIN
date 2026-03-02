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
    WAITING_BREAKOUT: 'WAITING_BREAKOUT',
    BREAKOUT_DETECTED: 'BREAKOUT_DETECTED',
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
    BREAKOUT_DETECTED: 'BREAKOUT_DETECTED',
} as const;

export type SessionEventType = typeof SessionEvents[keyof typeof SessionEvents];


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

export interface BreakoutDetectedEvent {
    sessionId: string;
    symbolId: string;
    zoneGroupId: string;
    breakoutType: 'BULLISH' | 'BEARISH';
    breakoutCandle: any;
}
