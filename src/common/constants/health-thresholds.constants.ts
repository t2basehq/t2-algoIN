/**
 * Health Status Thresholds
 * Defines thresholds for determining health status across all services
 */

/**
 * WebSocket Market Data thresholds
 */
export const WS_THRESHOLDS = {
    /**
     * Last tick age thresholds (in seconds)
     * When market is OPEN:
     * - < 15s = operational
     * - 15-60s = stale (degraded)
     * - > 60s = down
     */
    LAST_TICK_AGE_OPERATIONAL: 15,
    LAST_TICK_AGE_STALE: 60,
} as const;

/**
 * Trading API thresholds
 */
export const TRADING_THRESHOLDS = {
    /**
     * Latency thresholds (in milliseconds)
     * - ≤ 1000ms = operational
     * - > 1000ms = warning
     */
    LATENCY_OPERATIONAL: 1000,
} as const;

/**
 * Database thresholds
 */
export const DATABASE_THRESHOLDS = {
    /**
     * Latency thresholds (in milliseconds)
     * - ≤ 300ms = operational
     * - > 300ms = degraded
     */
    LATENCY_OPERATIONAL: 300,
} as const;

/**
 * Worker thresholds
 */
export const WORKER_THRESHOLDS = {
    /**
     * Heartbeat age thresholds (in seconds)
     * - ≤ 15s = operational
     * - 15-60s = degraded
     * - > 60s = down
     */
    HEARTBEAT_OPERATIONAL: 15,
    HEARTBEAT_DEGRADED: 60,
} as const;

/**
 * Auth thresholds
 */
export const AUTH_THRESHOLDS = {
    /**
     * Last validation success age (in seconds)
     * - ≤ 15 minutes (900s) = ok
     * - > 15 minutes = error
     */
    LAST_VALIDATION_AGE_OK: 900, // 15 minutes
} as const;

/**
 * Notifications thresholds
 */
export const NOTIFICATIONS_THRESHOLDS = {
    /**
     * Last success age (in seconds)
     * - ≤ 15 minutes (900s) = ok
     * - > 15 minutes = error
     */
    LAST_SUCCESS_AGE_OK: 900, // 15 minutes
} as const;



