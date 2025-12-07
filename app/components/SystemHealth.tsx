'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useSystemHealth } from '../hooks/useSystemHealth';
import { useKillSwitch } from '../contexts/KillSwitchContext';

/**
 * Get status color for traffic light
 */
function getStatusColor(status: string): string {
    switch (status) {
        case 'operational':
        case 'ok':
        case 'connected':
            return 'bg-green-500';
        case 'degraded':
        case 'warning':
        case 'stale':
            return 'bg-yellow-500';
        case 'down':
        case 'error':
        case 'disconnected':
        case 'reconnecting':
            return 'bg-red-500';
        default:
            return 'bg-gray-500';
    }
}

/**
 * Get border color based on health status
 */
function getBorderColor(status: 'green' | 'yellow' | 'red'): string {
    switch (status) {
        case 'green':
            return 'rgba(16, 185, 129, 0.5)'; // green-500 with opacity
        case 'yellow':
            return 'rgba(245, 158, 11, 0.5)'; // yellow-500 with opacity
        case 'red':
            return 'rgba(239, 68, 68, 0.5)'; // red-500 with opacity
        default:
            return 'rgba(107, 114, 128, 0.5)'; // gray-500 with opacity
    }
}

/**
 * Get overall health status for Market Data based on status and connected
 */
function getMarketDataHealthStatus(
    status: string,
    connected: boolean,
): 'green' | 'yellow' | 'red' {
    const isStatusGood =
        status === 'operational' || status === 'connected' || status === 'ok';
    const isStatusBad =
        status === 'down' ||
        status === 'disconnected' ||
        status === 'error' ||
        status === 'reconnecting';

    // Both good: green (status is good AND connected is Yes)
    if (isStatusGood && connected) {
        return 'green';
    }

    // Both bad: red (status is bad AND connected is No)
    if (isStatusBad && !connected) {
        return 'red';
    }

    // One fails: yellow (any other combination)
    // - status is good but not connected
    // - status is bad but connected
    // - status is warning/degraded/stale (regardless of connected)
    return 'yellow';
}

/**
 * Get overall health status for Trading based on 4 metrics
 * Green: all 4 working
 * Yellow: 3 working (1 not working)
 * Red: 2 or more not working
 */
function getTradingHealthStatus(
    status: string,
    reachable: boolean,
    latencyMs: number,
    tokenValid: boolean,
): 'green' | 'yellow' | 'red' {
    // Check each metric
    const isStatusGood =
        status === 'operational' || status === 'ok' || status === 'connected';
    const isReachableGood = reachable;
    const isLatencyGood = latencyMs < 1000; // Less than 1 second is good
    const isTokenValid = tokenValid;

    // Count how many are working
    let workingCount = 0;
    if (isStatusGood) workingCount++;
    if (isReachableGood) workingCount++;
    if (isLatencyGood) workingCount++;
    if (isTokenValid) workingCount++;

    // Green: all 4 working
    if (workingCount === 4) {
        return 'green';
    }

    // Red: 2 or more not working (2 or fewer working)
    if (workingCount <= 2) {
        return 'red';
    }

    // Yellow: exactly 3 working (1 not working)
    return 'yellow';
}

/**
 * Get overall health status for System based on 3 metrics
 * Green: all 3 working (status, uptime, memory)
 * Red: status is not working
 */
function getSystemHealthStatus(
    status: string,
    uptimeSeconds: number,
    memoryMB: number,
): 'green' | 'red' {
    // Check if status is working
    const isStatusGood =
        status === 'operational' || status === 'ok' || status === 'connected';

    // Check if uptime is valid (greater than 0 means system is running)
    const isUptimeGood = uptimeSeconds > 0;

    // Check if memory is reasonable (greater than 0 and less than some threshold, e.g., 100GB = 102400MB)
    const isMemoryGood = memoryMB > 0 && memoryMB < 102400;

    // Red: status is not working
    if (!isStatusGood) {
        return 'red';
    }

    // Green: all three are working
    if (isStatusGood && isUptimeGood && isMemoryGood) {
        return 'green';
    }

    // If status is good but others fail, still show red (status is primary indicator)
    return 'red';
}

/**
 * Get overall health status for Database based on 3 metrics
 * Green: all 3 working (status, connected, latency)
 * Yellow: 2 or more working (but not all 3)
 * Red: any one failed
 */
function getDatabaseHealthStatus(
    status: string,
    connected: boolean,
    latencyMs: number,
): 'green' | 'yellow' | 'red' {
    // Check each metric
    const isStatusGood =
        status === 'operational' || status === 'ok' || status === 'connected';
    const isConnectedGood = connected;
    const isLatencyGood = latencyMs < 1000; // Less than 1 second is good

    // Count how many are working
    let workingCount = 0;
    if (isStatusGood) workingCount++;
    if (isConnectedGood) workingCount++;
    if (isLatencyGood) workingCount++;

    // Red: any one failed (1 or fewer working)
    if (workingCount <= 1) {
        return 'red';
    }

    // Green: all 3 working
    if (workingCount === 3) {
        return 'green';
    }

    // Yellow: 2 working (but not all 3)
    return 'yellow';
}

/**
 * Get overall health status for Exchange Connector based on 4 metrics
 * Green: more than 2 working (3 or 4 working)
 * Yellow: one or two not working (2 or 3 working)
 * Red: nothing works (0 or 1 working)
 */
function getExchangeConnectorHealthStatus(
    status: string,
    tokenValid: boolean,
    rateLimited: boolean,
    reachable: boolean,
): 'green' | 'yellow' | 'red' {
    // Check each metric
    const isStatusGood =
        status === 'operational' || status === 'ok' || status === 'connected';
    const isTokenValid = tokenValid;
    const isNotRateLimited = !rateLimited; // Rate limited is bad
    const isReachable = reachable;

    // Count how many are working
    let workingCount = 0;
    if (isStatusGood) workingCount++;
    if (isTokenValid) workingCount++;
    if (isNotRateLimited) workingCount++;
    if (isReachable) workingCount++;

    // Red: nothing works (0 or 1 working)
    if (workingCount <= 1) {
        return 'red';
    }

    // Green: more than 2 working (3 or 4 working)
    if (workingCount >= 3) {
        return 'green';
    }

    // Yellow: one or two not working (2 working)
    return 'yellow';
}

/**
 * Get overall health status for Login/Auth
 * Green: working (status is 'ok')
 * Red: not working (status is 'error')
 */
function getLoginAuthHealthStatus(authStatus: string): 'green' | 'red' {
    // Check if auth is working
    const isAuthGood = authStatus === 'ok';

    // Green: working
    if (isAuthGood) {
        return 'green';
    }

    // Red: not working
    return 'red';
}

/**
 * Get overall health status for Workers based on 4 worker metrics
 * Green: all 4 working
 * Yellow: more than 2 don't work (2 or fewer working)
 * Red: nothing works (0 working)
 */
function getWorkersHealthStatus(
    ordersPolling: { lastHeartbeatAt: string | null },
    marketFeedWorker: { lastHeartbeatAt: string | null },
    tpEngine: { lastHeartbeatAt: string | null },
    notifications: { lastHeartbeatAt: string | null },
): 'green' | 'yellow' | 'red' {
    // Check each worker - if it has a recent heartbeat, it's working
    // Consider a worker working if it has a heartbeat within the last 5 minutes (300 seconds)
    const now = Date.now();
    const fiveMinutesAgo = now - 300000; // 5 minutes in milliseconds

    const isOrdersPollingWorking = ordersPolling.lastHeartbeatAt
        ? new Date(ordersPolling.lastHeartbeatAt).getTime() > fiveMinutesAgo
        : false;

    const isMarketFeedWorking = marketFeedWorker.lastHeartbeatAt
        ? new Date(marketFeedWorker.lastHeartbeatAt).getTime() > fiveMinutesAgo
        : false;

    const isTpEngineWorking = tpEngine.lastHeartbeatAt
        ? new Date(tpEngine.lastHeartbeatAt).getTime() > fiveMinutesAgo
        : false;

    const isNotificationsWorking = notifications.lastHeartbeatAt
        ? new Date(notifications.lastHeartbeatAt).getTime() > fiveMinutesAgo
        : false;

    // Count how many are working
    let workingCount = 0;
    if (isOrdersPollingWorking) workingCount++;
    if (isMarketFeedWorking) workingCount++;
    if (isTpEngineWorking) workingCount++;
    if (isNotificationsWorking) workingCount++;

    // Red: nothing works (0 working)
    if (workingCount === 0) {
        return 'red';
    }

    // Green: all 4 working
    if (workingCount === 4) {
        return 'green';
    }

    // Yellow: more than 2 don't work (2 or fewer working)
    return 'yellow';
}

/**
 * Get health icon component
 */
function HealthIcon({
    status,
    noBackground = false,
}: {
    status: 'green' | 'yellow' | 'red';
    noBackground?: boolean;
}) {
    const iconConfig = {
        green: {
            color: '#10b981',
            icon: (
                <svg
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    style={{ display: 'block' }}
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2.5}
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                </svg>
            ),
        },
        yellow: {
            color: '#f59e0b',
            icon: (
                <svg
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    style={{ display: 'block' }}
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2.5}
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                    />
                </svg>
            ),
        },
        red: {
            color: '#ef4444',
            icon: (
                <svg
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    style={{ display: 'block' }}
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2.5}
                        d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                </svg>
            ),
        },
    };

    const config = iconConfig[status];

    return (
        <div
            className="flex items-center justify-center rounded-full transition-all duration-300"
            style={{
                backgroundColor: noBackground
                    ? 'transparent'
                    : `${config.color}15`,
                color: config.color,
                width: '20px',
                height: '20px',
                padding: '0',
            }}
        >
            {config.icon}
        </div>
    );
}

/**
 * Format uptime
 */
function formatUptime(seconds: number): string {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    if (days > 0) {
        return `${days}d ${hours}h ${minutes}m`;
    } else if (hours > 0) {
        return `${hours}h ${minutes}m`;
    } else {
        return `${minutes}m`;
    }
}

/**
 * Format time ago
 */
function formatTimeAgo(isoString: string | null): string {
    if (!isoString) return 'Never';

    const date = new Date(isoString);
    const now = new Date();
    const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSeconds < 60) {
        return `${diffSeconds}s ago`;
    } else if (diffSeconds < 3600) {
        return `${Math.floor(diffSeconds / 60)}m ago`;
    } else if (diffSeconds < 86400) {
        return `${Math.floor(diffSeconds / 3600)}h ago`;
    } else {
        return `${Math.floor(diffSeconds / 86400)}d ago`;
    }
}

/**
 * Format date and time for display
 */
function formatDateTime(date: Date | null): string {
    if (!date) return 'Never';

    return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
    });
}

/**
 * Hook to track value changes and return flash state
 * Only shows flash for the most recently updated value
 */
function useValueFlash<T>(
    currentValue: T,
    isGoodChange: (oldVal: T, newVal: T) => boolean,
    fieldId: string,
    latestUpdatedField: string | null,
    setLatestUpdatedField: (field: string | null) => void,
) {
    const [flashState, setFlashState] = useState<'good' | 'bad' | null>(null);
    const prevValueRef = useRef<T | null>(null);
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => {
        if (
            prevValueRef.current !== null &&
            prevValueRef.current !== currentValue
        ) {
            // Clear any existing timeout
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }

            // Set this as the latest updated field (this will clear other fields)
            setLatestUpdatedField(fieldId);

            // Determine if change is good or bad
            const isGood = isGoodChange(prevValueRef.current, currentValue);
            setFlashState(isGood ? 'good' : 'bad');

            // Clear flash after 2 seconds
            timeoutRef.current = setTimeout(() => {
                setFlashState(null);
                if (latestUpdatedField === fieldId) {
                    setLatestUpdatedField(null);
                }
            }, 2000);
        } else if (latestUpdatedField !== fieldId) {
            // If another field was updated, clear this one's flash
            setFlashState(null);
        }

        prevValueRef.current = currentValue;

        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
        };
    }, [
        currentValue,
        isGoodChange,
        fieldId,
        latestUpdatedField,
        setLatestUpdatedField,
    ]);

    // Only show flash if this is the latest updated field
    return latestUpdatedField === fieldId ? flashState : null;
}

export default function SystemHealth() {
    const { isKilled } = useKillSwitch();
    const {
        systemHealth,
        webSocketStatus,
        databaseStatus,
        tradingStatus,
        workersStatus,
        isLoading,
        error,
        lastUpdated,
        refetch,
    } = useSystemHealth();

    // Track which field was most recently updated
    const [latestUpdatedField, setLatestUpdatedField] = useState<string | null>(
        null,
    );

    // Track changes for Market Data fields
    const statusFlash = useValueFlash(
        webSocketStatus?.status || '',
        (oldVal, newVal) => {
            const oldGood =
                oldVal === 'operational' ||
                oldVal === 'ok' ||
                oldVal === 'connected';
            const newGood =
                newVal === 'operational' ||
                newVal === 'ok' ||
                newVal === 'connected';
            return newGood && !oldGood; // Good if changed from bad to good
        },
        'status',
        latestUpdatedField,
        setLatestUpdatedField,
    );

    const connectedFlash = useValueFlash(
        webSocketStatus?.connected ?? false,
        (oldVal, newVal) => newVal && !oldVal, // Good if changed from false to true
        'connected',
        latestUpdatedField,
        setLatestUpdatedField,
    );

    const symbolsFlash = useValueFlash(
        webSocketStatus?.subscribedSymbolsCount ?? 0,
        (oldVal, newVal) => newVal > oldVal, // Good if increased
        'symbols',
        latestUpdatedField,
        setLatestUpdatedField,
    );

    const tickAgeFlash = useValueFlash(
        webSocketStatus?.lastTickAgeSeconds ?? 0,
        (oldVal, newVal) => newVal < oldVal, // Good if decreased (fresher data)
        'tickAge',
        latestUpdatedField,
        setLatestUpdatedField,
    );

    const reconnectsFlash = useValueFlash(
        webSocketStatus?.reconnectsLastHour ?? 0,
        (oldVal, newVal) => newVal < oldVal, // Good if decreased
        'reconnects',
        latestUpdatedField,
        setLatestUpdatedField,
    );

    const lastTickFlash = useValueFlash(
        webSocketStatus?.lastTickAt || null,
        (oldVal, newVal) => {
            if (!oldVal && newVal) return true; // Good if we got a new tick
            if (oldVal && newVal) {
                // Good if the new tick is more recent
                return new Date(newVal).getTime() > new Date(oldVal).getTime();
            }
            return false;
        },
        'lastTick',
        latestUpdatedField,
        setLatestUpdatedField,
    );

    // Track which Trading field was most recently updated
    const [latestUpdatedTradingField, setLatestUpdatedTradingField] = useState<
        string | null
    >(null);

    // Track changes for Trading fields
    const tradingStatusFlash = useValueFlash(
        tradingStatus?.status || '',
        (oldVal, newVal) => {
            const oldGood =
                oldVal === 'operational' ||
                oldVal === 'ok' ||
                oldVal === 'connected';
            const newGood =
                newVal === 'operational' ||
                newVal === 'ok' ||
                newVal === 'connected';
            return newGood && !oldGood; // Good if changed from bad to good
        },
        'trading-status',
        latestUpdatedTradingField,
        setLatestUpdatedTradingField,
    );

    const tradingReachableFlash = useValueFlash(
        tradingStatus?.restReachable ?? false,
        (oldVal, newVal) => newVal && !oldVal, // Good if changed from false to true
        'trading-reachable',
        latestUpdatedTradingField,
        setLatestUpdatedTradingField,
    );

    const tradingLatencyFlash = useValueFlash(
        tradingStatus?.lastRestLatencyMs ?? 0,
        (oldVal, newVal) => newVal < oldVal, // Good if decreased (lower latency)
        'trading-latency',
        latestUpdatedTradingField,
        setLatestUpdatedTradingField,
    );

    const tradingTokenFlash = useValueFlash(
        tradingStatus?.tokenValid ?? false,
        (oldVal, newVal) => newVal && !oldVal, // Good if changed from false to true
        'trading-token',
        latestUpdatedTradingField,
        setLatestUpdatedTradingField,
    );

    // Track which System field was most recently updated
    const [latestUpdatedSystemField, setLatestUpdatedSystemField] = useState<
        string | null
    >(null);

    // Track changes for System fields
    const systemStatusFlash = useValueFlash(
        systemHealth?.status || '',
        (oldVal, newVal) => {
            const oldGood =
                oldVal === 'operational' ||
                oldVal === 'ok' ||
                oldVal === 'healthy';
            const newGood =
                newVal === 'operational' ||
                newVal === 'ok' ||
                newVal === 'healthy';
            return newGood && !oldGood; // Good if changed from bad to good
        },
        'system-status',
        latestUpdatedSystemField,
        setLatestUpdatedSystemField,
    );

    const systemUptimeFlash = useValueFlash(
        systemHealth?.uptimeSeconds ?? 0,
        (oldVal, newVal) => newVal > oldVal, // Good if increased (system running longer)
        'system-uptime',
        latestUpdatedSystemField,
        setLatestUpdatedSystemField,
    );

    const systemMemoryFlash = useValueFlash(
        systemHealth?.memoryMB ?? 0,
        (oldVal, newVal) => newVal < oldVal, // Good if decreased (less memory used)
        'system-memory',
        latestUpdatedSystemField,
        setLatestUpdatedSystemField,
    );

    // Track which Database field was most recently updated
    const [latestUpdatedDatabaseField, setLatestUpdatedDatabaseField] =
        useState<string | null>(null);

    // Track changes for Database fields
    const databaseStatusFlash = useValueFlash(
        databaseStatus?.status || '',
        (oldVal, newVal) => {
            const oldGood =
                oldVal === 'operational' ||
                oldVal === 'ok' ||
                oldVal === 'connected';
            const newGood =
                newVal === 'operational' ||
                newVal === 'ok' ||
                newVal === 'connected';
            return newGood && !oldGood; // Good if changed from bad to good
        },
        'database-status',
        latestUpdatedDatabaseField,
        setLatestUpdatedDatabaseField,
    );

    const databaseConnectedFlash = useValueFlash(
        databaseStatus?.connected ?? false,
        (oldVal, newVal) => newVal && !oldVal, // Good if changed from false to true
        'database-connected',
        latestUpdatedDatabaseField,
        setLatestUpdatedDatabaseField,
    );

    const databaseLatencyFlash = useValueFlash(
        databaseStatus?.latencyMs ?? 0,
        (oldVal, newVal) => newVal < oldVal, // Good if decreased (lower latency)
        'database-latency',
        latestUpdatedDatabaseField,
        setLatestUpdatedDatabaseField,
    );

    // Track which Exchange Connector field was most recently updated
    const [latestUpdatedExchangeField, setLatestUpdatedExchangeField] =
        useState<string | null>(null);

    // Track changes for Exchange Connector fields
    const exchangeStatusFlash = useValueFlash(
        tradingStatus?.status || '',
        (oldVal, newVal) => {
            const oldGood =
                oldVal === 'operational' ||
                oldVal === 'ok' ||
                oldVal === 'connected';
            const newGood =
                newVal === 'operational' ||
                newVal === 'ok' ||
                newVal === 'connected';
            return newGood && !oldGood; // Good if changed from bad to good
        },
        'exchange-status',
        latestUpdatedExchangeField,
        setLatestUpdatedExchangeField,
    );

    const exchangeTokenFlash = useValueFlash(
        tradingStatus?.tokenValid ?? false,
        (oldVal, newVal) => newVal && !oldVal, // Good if changed from false to true
        'exchange-token',
        latestUpdatedExchangeField,
        setLatestUpdatedExchangeField,
    );

    const exchangeRateLimitedFlash = useValueFlash(
        tradingStatus?.rateLimited ?? false,
        (oldVal, newVal) => !newVal && oldVal, // Good if changed from true to false (not rate limited)
        'exchange-rate-limited',
        latestUpdatedExchangeField,
        setLatestUpdatedExchangeField,
    );

    const exchangeReachableFlash = useValueFlash(
        tradingStatus?.restReachable ?? false,
        (oldVal, newVal) => newVal && !oldVal, // Good if changed from false to true
        'exchange-reachable',
        latestUpdatedExchangeField,
        setLatestUpdatedExchangeField,
    );

    // Track which Workers field was most recently updated
    const [latestUpdatedWorkersField, setLatestUpdatedWorkersField] = useState<
        string | null
    >(null);

    // Track changes for Workers fields
    const workersStatusFlash = useValueFlash(
        workersStatus?.status || '',
        (oldVal, newVal) => {
            const oldGood =
                oldVal === 'operational' ||
                oldVal === 'ok' ||
                oldVal === 'healthy';
            const newGood =
                newVal === 'operational' ||
                newVal === 'ok' ||
                newVal === 'healthy';
            return newGood && !oldGood; // Good if changed from bad to good
        },
        'workers-status',
        latestUpdatedWorkersField,
        setLatestUpdatedWorkersField,
    );

    const workersOrdersPollingFlash = useValueFlash(
        workersStatus?.ordersPolling?.lastHeartbeatAt || null,
        (oldVal, newVal) => {
            if (!oldVal && newVal) return true; // Good if we got a new heartbeat
            if (oldVal && newVal) {
                // Good if the new heartbeat is more recent
                return new Date(newVal).getTime() > new Date(oldVal).getTime();
            }
            return false;
        },
        'workers-orders-polling',
        latestUpdatedWorkersField,
        setLatestUpdatedWorkersField,
    );

    const workersMarketFeedFlash = useValueFlash(
        workersStatus?.marketFeedWorker?.lastHeartbeatAt || null,
        (oldVal, newVal) => {
            if (!oldVal && newVal) return true; // Good if we got a new heartbeat
            if (oldVal && newVal) {
                // Good if the new heartbeat is more recent
                return new Date(newVal).getTime() > new Date(oldVal).getTime();
            }
            return false;
        },
        'workers-market-feed',
        latestUpdatedWorkersField,
        setLatestUpdatedWorkersField,
    );

    const workersTpEngineFlash = useValueFlash(
        workersStatus?.tpEngine?.lastHeartbeatAt || null,
        (oldVal, newVal) => {
            if (!oldVal && newVal) return true; // Good if we got a new heartbeat
            if (oldVal && newVal) {
                // Good if the new heartbeat is more recent
                return new Date(newVal).getTime() > new Date(oldVal).getTime();
            }
            return false;
        },
        'workers-tp-engine',
        latestUpdatedWorkersField,
        setLatestUpdatedWorkersField,
    );

    const workersNotificationsFlash = useValueFlash(
        workersStatus?.notifications?.lastHeartbeatAt || null,
        (oldVal, newVal) => {
            if (!oldVal && newVal) return true; // Good if we got a new heartbeat
            if (oldVal && newVal) {
                // Good if the new heartbeat is more recent
                return new Date(newVal).getTime() > new Date(oldVal).getTime();
            }
            return false;
        },
        'workers-notifications',
        latestUpdatedWorkersField,
        setLatestUpdatedWorkersField,
    );

    if (isLoading && !systemHealth) {
        return (
            <div className="system-health-container">
                <div className="system-health-content">
                    <div className="text-center py-12">
                        <div
                            className="animate-spin rounded-full h-12 w-12 border-b-2 mx-auto"
                            style={{ borderColor: 'var(--primary-color)' }}
                        ></div>
                        <p
                            className="mt-4 font-medium"
                            style={{ color: 'var(--text-secondary)' }}
                        >
                            Loading system health...
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    // Calculate health status for each card and prepare card configurations
    type CardConfig = {
        id: string;
        name: string;
        status: 'green' | 'yellow' | 'red';
        render: () => React.ReactNode;
        isTrading?: boolean;
    };

    const cards: CardConfig[] = [];

    // Market Data Card
    if (webSocketStatus) {
        const marketDataStatus = getMarketDataHealthStatus(
            webSocketStatus.status,
            webSocketStatus.connected,
        );
        cards.push({
            id: 'market-data',
            name: 'Market Data',
            status: marketDataStatus,
            render: () => (
                <>
                    {/* Market Data (WebSocket) Card */}
                    {webSocketStatus && (
                        <div
                            className="health-card rounded-xl overflow-hidden flex flex-col max-h-72 transition-all duration-300 hover:scale-[1.02] hover:shadow-lg"
                            style={{
                                backgroundColor: 'var(--bg-card)',
                                width: 'calc(100% - 0.5rem)',
                                maxWidth: 'calc(100% - 0.5rem)',
                                marginLeft: 'auto',
                                marginRight: '0.5rem',
                                marginBottom: '1rem',
                                border: `2px solid ${getBorderColor(marketDataStatus)}`,
                                borderRadius: '0.75rem',
                            }}
                        >
                            <div className="px-6 pt-5 pb-3">
                                <div
                                    className="mb-4 flex-shrink-0"
                                    style={{
                                        position: 'relative',
                                        width: '100%',
                                    }}
                                >
                                    <h2
                                        className="text-lg font-bold"
                                        style={{
                                            color: 'var(--text-primary)',
                                            textAlign: 'center',
                                            width: '100%',
                                        }}
                                    >
                                        Market Data
                                    </h2>
                                    <div
                                        style={{
                                            position: 'absolute',
                                            right: '0',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <div
                                            style={{ transform: 'scale(1.4)' }}
                                        >
                                            <HealthIcon
                                                status={marketDataStatus}
                                                noBackground={true}
                                            />
                                        </div>
                                        <div
                                            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${getStatusColor(webSocketStatus.status)} shadow-lg`}
                                        ></div>
                                    </div>
                                </div>
                            </div>
                            <div
                                className="pb-5"
                                style={{
                                    paddingLeft: '1.5rem',
                                    paddingRight: '1.5rem',
                                }}
                            >
                                <div className="space-y-2.5 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full health-card-scroll">
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Status:
                                        </span>
                                        <span
                                            className="font-semibold capitalize text-right truncate min-w-0 px-2 py-0.5 rounded transition-colors duration-300"
                                            style={{
                                                color:
                                                    statusFlash === 'good'
                                                        ? '#10b981'
                                                        : statusFlash === 'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                                backgroundColor:
                                                    statusFlash === 'good'
                                                        ? 'rgba(16, 185, 129, 0.2)'
                                                        : statusFlash === 'bad'
                                                          ? 'rgba(239, 68, 68, 0.2)'
                                                          : 'rgba(59, 130, 246, 0.1)',
                                            }}
                                        >
                                            {webSocketStatus.status}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Connected:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    connectedFlash === 'good'
                                                        ? '#10b981'
                                                        : connectedFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {webSocketStatus.connected
                                                ? 'Yes'
                                                : 'No'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Subscribed Symbols:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    symbolsFlash === 'good'
                                                        ? '#10b981'
                                                        : symbolsFlash === 'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {
                                                webSocketStatus.subscribedSymbolsCount
                                            }
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Last Tick Age:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    tickAgeFlash === 'good'
                                                        ? '#10b981'
                                                        : tickAgeFlash === 'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {webSocketStatus.lastTickAgeSeconds}
                                            s
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Reconnects (1h):
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    reconnectsFlash === 'good'
                                                        ? '#10b981'
                                                        : reconnectsFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {webSocketStatus.reconnectsLastHour}
                                        </span>
                                    </div>
                                    {webSocketStatus.lastTickAt && (
                                        <div className="flex justify-between items-center gap-2 w-full py-1">
                                            <span
                                                className="flex-shrink-0 font-medium"
                                                style={{
                                                    color: 'var(--text-secondary)',
                                                }}
                                            >
                                                Last Tick:
                                            </span>
                                            <span
                                                className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                                style={{
                                                    color:
                                                        lastTickFlash === 'good'
                                                            ? '#10b981'
                                                            : lastTickFlash ===
                                                                'bad'
                                                              ? '#ef4444'
                                                              : 'var(--text-primary)',
                                                }}
                                            >
                                                {formatTimeAgo(
                                                    webSocketStatus.lastTickAt,
                                                )}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </>
            ),
        });
    }

    // Trading Card (Current Order - default)
    if (tradingStatus) {
        const tradingCardStatus = getTradingHealthStatus(
            tradingStatus.status,
            tradingStatus.restReachable,
            tradingStatus.lastRestLatencyMs,
            tradingStatus.tokenValid,
        );
        cards.push({
            id: 'trading',
            name: 'Trading',
            status: tradingCardStatus,
            isTrading: true,
            render: () => (
                <>
                    {/* Trading Card */}
                    {tradingStatus && (
                        <div
                            className="health-card rounded-xl overflow-hidden flex flex-col max-h-72 transition-all duration-300 hover:scale-[1.02] hover:shadow-lg"
                            style={{
                                backgroundColor: 'var(--bg-card)',
                                width: 'calc(100% - 0.5rem)',
                                maxWidth: 'calc(100% - 0.5rem)',
                                marginLeft: 'auto',
                                marginRight: '0.5rem',
                                marginBottom: '1rem',
                                border: `2px solid ${getBorderColor(tradingCardStatus)}`,
                                borderRadius: '0.75rem',
                            }}
                        >
                            <div className="px-6 pt-5 pb-3">
                                <div
                                    className="mb-4 flex-shrink-0"
                                    style={{
                                        position: 'relative',
                                        width: '100%',
                                    }}
                                >
                                    <h2
                                        className="text-lg font-bold"
                                        style={{
                                            color: 'var(--text-primary)',
                                            textAlign: 'center',
                                            width: '100%',
                                        }}
                                    >
                                        Trading
                                    </h2>
                                    <div
                                        style={{
                                            position: 'absolute',
                                            right: '0',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <div
                                            style={{ transform: 'scale(1.4)' }}
                                        >
                                            <HealthIcon
                                                status={tradingCardStatus}
                                                noBackground={true}
                                            />
                                        </div>
                                        <div
                                            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${getStatusColor(tradingStatus.status)} shadow-lg`}
                                        ></div>
                                    </div>
                                </div>
                            </div>
                            <div
                                className="pb-5"
                                style={{
                                    paddingLeft: '1.5rem',
                                    paddingRight: '1.5rem',
                                }}
                            >
                                <div className="space-y-2.5 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full health-card-scroll">
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Status:
                                        </span>
                                        <span
                                            className="font-semibold capitalize text-right truncate min-w-0 px-2 py-0.5 rounded transition-colors duration-300"
                                            style={{
                                                color:
                                                    tradingStatusFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : tradingStatusFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                                backgroundColor:
                                                    tradingStatusFlash ===
                                                    'good'
                                                        ? 'rgba(16, 185, 129, 0.2)'
                                                        : tradingStatusFlash ===
                                                            'bad'
                                                          ? 'rgba(239, 68, 68, 0.2)'
                                                          : 'rgba(59, 130, 246, 0.1)',
                                            }}
                                        >
                                            {tradingStatus.status}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Reachable:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    tradingReachableFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : tradingReachableFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {tradingStatus.restReachable
                                                ? 'Yes'
                                                : 'No'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Latency:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    tradingLatencyFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : tradingLatencyFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {tradingStatus.lastRestLatencyMs}ms
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Token Valid:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    tradingTokenFlash === 'good'
                                                        ? '#10b981'
                                                        : tradingTokenFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {tradingStatus.tokenValid
                                                ? 'Yes'
                                                : 'No'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </>
            ),
        });
    }

    // System Card
    if (systemHealth) {
        const systemCardStatus = getSystemHealthStatus(
            systemHealth.status,
            systemHealth.uptimeSeconds,
            systemHealth.memoryMB,
        );
        cards.push({
            id: 'system',
            name: 'System',
            status: systemCardStatus,
            render: () => (
                <>
                    {/* System Card */}
                    {systemHealth && (
                        <div
                            className="health-card rounded-xl overflow-hidden flex flex-col max-h-72 transition-all duration-300 hover:scale-[1.02] hover:shadow-lg"
                            style={{
                                backgroundColor: 'var(--bg-card)',
                                width: 'calc(100% - 0.5rem)',
                                maxWidth: 'calc(100% - 0.5rem)',
                                marginLeft: 'auto',
                                marginRight: '0.5rem',
                                marginBottom: '1rem',
                                border: `2px solid ${getBorderColor(systemCardStatus)}`,
                                borderRadius: '0.75rem',
                            }}
                        >
                            <div className="px-6 pt-5 pb-3">
                                <div
                                    className="mb-4 flex-shrink-0"
                                    style={{
                                        position: 'relative',
                                        width: '100%',
                                    }}
                                >
                                    <h2
                                        className="text-lg font-bold"
                                        style={{
                                            color: 'var(--text-primary)',
                                            textAlign: 'center',
                                            width: '100%',
                                        }}
                                    >
                                        System
                                    </h2>
                                    <div
                                        style={{
                                            position: 'absolute',
                                            right: '0',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <div
                                            style={{ transform: 'scale(1.4)' }}
                                        >
                                            <HealthIcon
                                                status={systemCardStatus}
                                                noBackground={true}
                                            />
                                        </div>
                                        <div
                                            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${getStatusColor(systemHealth.status)} shadow-lg`}
                                        ></div>
                                    </div>
                                </div>
                            </div>
                            <div
                                className="pb-5"
                                style={{
                                    paddingLeft: '1.5rem',
                                    paddingRight: '1.5rem',
                                }}
                            >
                                <div className="space-y-2.5 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full health-card-scroll">
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Status:
                                        </span>
                                        <span
                                            className="font-semibold capitalize text-right truncate min-w-0 px-2 py-0.5 rounded transition-colors duration-300"
                                            style={{
                                                color:
                                                    systemStatusFlash === 'good'
                                                        ? '#10b981'
                                                        : systemStatusFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                                backgroundColor:
                                                    systemStatusFlash === 'good'
                                                        ? 'rgba(16, 185, 129, 0.2)'
                                                        : systemStatusFlash ===
                                                            'bad'
                                                          ? 'rgba(239, 68, 68, 0.2)'
                                                          : 'rgba(59, 130, 246, 0.1)',
                                            }}
                                        >
                                            {systemHealth.status}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Uptime:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    systemUptimeFlash === 'good'
                                                        ? '#10b981'
                                                        : systemUptimeFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {formatUptime(
                                                systemHealth.uptimeSeconds,
                                            )}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Memory:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    systemMemoryFlash === 'good'
                                                        ? '#10b981'
                                                        : systemMemoryFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {systemHealth.memoryMB} MB
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </>
            ),
        });
    }

    // Database Card
    if (databaseStatus) {
        const databaseCardStatus = getDatabaseHealthStatus(
            databaseStatus.status,
            databaseStatus.connected,
            databaseStatus.latencyMs,
        );
        cards.push({
            id: 'database',
            name: 'Database',
            status: databaseCardStatus,
            render: () => (
                <>
                    {/* Database Card */}
                    {databaseStatus && (
                        <div
                            className="health-card rounded-xl overflow-hidden flex flex-col max-h-72 transition-all duration-300 hover:scale-[1.02] hover:shadow-lg"
                            style={{
                                backgroundColor: 'var(--bg-card)',
                                width: 'calc(100% - 0.5rem)',
                                maxWidth: 'calc(100% - 0.5rem)',
                                marginLeft: 'auto',
                                marginRight: '0.5rem',
                                marginBottom: '1rem',
                                border: `2px solid ${getBorderColor(databaseCardStatus)}`,
                                borderRadius: '0.75rem',
                            }}
                        >
                            <div className="px-6 pt-5 pb-3">
                                <div
                                    className="mb-4 flex-shrink-0"
                                    style={{
                                        position: 'relative',
                                        width: '100%',
                                    }}
                                >
                                    <h2
                                        className="text-lg font-bold"
                                        style={{
                                            color: 'var(--text-primary)',
                                            textAlign: 'center',
                                            width: '100%',
                                        }}
                                    >
                                        Database
                                    </h2>
                                    <div
                                        style={{
                                            position: 'absolute',
                                            right: '0',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <div
                                            style={{ transform: 'scale(1.4)' }}
                                        >
                                            <HealthIcon
                                                status={databaseCardStatus}
                                                noBackground={true}
                                            />
                                        </div>
                                        <div
                                            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${getStatusColor(databaseStatus.status)} shadow-lg`}
                                        ></div>
                                    </div>
                                </div>
                            </div>
                            <div
                                className="pb-5"
                                style={{
                                    paddingLeft: '1.5rem',
                                    paddingRight: '1.5rem',
                                }}
                            >
                                <div className="space-y-2.5 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full health-card-scroll">
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Status:
                                        </span>
                                        <span
                                            className="font-semibold capitalize text-right truncate min-w-0 px-2 py-0.5 rounded transition-colors duration-300"
                                            style={{
                                                color:
                                                    databaseStatusFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : databaseStatusFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                                backgroundColor:
                                                    databaseStatusFlash ===
                                                    'good'
                                                        ? 'rgba(16, 185, 129, 0.2)'
                                                        : databaseStatusFlash ===
                                                            'bad'
                                                          ? 'rgba(239, 68, 68, 0.2)'
                                                          : 'rgba(59, 130, 246, 0.1)',
                                            }}
                                        >
                                            {databaseStatus.status}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Connected:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    databaseConnectedFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : databaseConnectedFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {databaseStatus.connected
                                                ? 'Yes'
                                                : 'No'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Latency:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    databaseLatencyFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : databaseLatencyFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {databaseStatus.latencyMs}ms
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </>
            ),
        });
    }

    // Exchange Connector Card
    if (tradingStatus) {
        const exchangeCardStatus = getExchangeConnectorHealthStatus(
            tradingStatus.status,
            tradingStatus.tokenValid,
            tradingStatus.rateLimited,
            tradingStatus.restReachable,
        );
        cards.push({
            id: 'exchange-connector',
            name: 'Exchange Connector',
            status: exchangeCardStatus,
            render: () => (
                <>
                    {/* Exchange Connector Card */}
                    {tradingStatus && (
                        <div
                            className="health-card rounded-xl overflow-hidden flex flex-col max-h-72 transition-all duration-300 hover:scale-[1.02] hover:shadow-lg"
                            style={{
                                backgroundColor: 'var(--bg-card)',
                                width: 'calc(100% - 0.5rem)',
                                maxWidth: 'calc(100% - 0.5rem)',
                                marginLeft: 'auto',
                                marginRight: '0.5rem',
                                marginBottom: '1rem',
                                border: `2px solid ${getBorderColor(exchangeCardStatus)}`,
                                borderRadius: '0.75rem',
                            }}
                        >
                            <div className="px-6 pt-5 pb-3">
                                <div
                                    className="mb-4 flex-shrink-0"
                                    style={{
                                        position: 'relative',
                                        width: '100%',
                                    }}
                                >
                                    <h2
                                        className="text-lg font-bold"
                                        style={{
                                            color: 'var(--text-primary)',
                                            textAlign: 'center',
                                            width: '100%',
                                        }}
                                    >
                                        Exchange Connector
                                    </h2>
                                    <div
                                        style={{
                                            position: 'absolute',
                                            right: '0',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <div
                                            style={{ transform: 'scale(1.4)' }}
                                        >
                                            <HealthIcon
                                                status={exchangeCardStatus}
                                                noBackground={true}
                                            />
                                        </div>
                                        <div
                                            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${getStatusColor(tradingStatus.status)} shadow-lg`}
                                        ></div>
                                    </div>
                                </div>
                            </div>
                            <div
                                className="pb-5"
                                style={{
                                    paddingLeft: '1.5rem',
                                    paddingRight: '1.5rem',
                                }}
                            >
                                <div className="space-y-2.5 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full health-card-scroll">
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Status:
                                        </span>
                                        <span
                                            className="font-semibold capitalize text-right truncate min-w-0 px-2 py-0.5 rounded transition-colors duration-300"
                                            style={{
                                                color:
                                                    exchangeStatusFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : exchangeStatusFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                                backgroundColor:
                                                    exchangeStatusFlash ===
                                                    'good'
                                                        ? 'rgba(16, 185, 129, 0.2)'
                                                        : exchangeStatusFlash ===
                                                            'bad'
                                                          ? 'rgba(239, 68, 68, 0.2)'
                                                          : 'rgba(59, 130, 246, 0.1)',
                                            }}
                                        >
                                            {tradingStatus.status}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Token Valid:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    exchangeTokenFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : exchangeTokenFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {tradingStatus.tokenValid
                                                ? 'Yes'
                                                : 'No'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Rate Limited:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    exchangeRateLimitedFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : exchangeRateLimitedFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {tradingStatus.rateLimited
                                                ? 'Yes'
                                                : 'No'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Reachable:
                                        </span>
                                        <span
                                            className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                            style={{
                                                color:
                                                    exchangeReachableFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : exchangeReachableFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                            }}
                                        >
                                            {tradingStatus.restReachable
                                                ? 'Yes'
                                                : 'No'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </>
            ),
        });
    }

    // Login/Auth Card
    if (systemHealth) {
        const loginAuthStatus = getLoginAuthHealthStatus(
            systemHealth.services?.auth || 'error',
        );
        cards.push({
            id: 'login-auth',
            name: 'Login/Auth',
            status: loginAuthStatus,
            render: () => (
                <>
                    {/* Login/Auth Card */}
                    {systemHealth && (
                        <div
                            className="health-card rounded-xl p-5 overflow-hidden flex flex-col max-h-72 transition-all duration-300 hover:scale-[1.02] hover:shadow-lg"
                            style={{
                                backgroundColor: 'var(--bg-card)',
                                width: 'calc(100% - 0.5rem)',
                                maxWidth: 'calc(100% - 0.5rem)',
                                marginLeft: 'auto',
                                marginRight: '0.5rem',
                                marginBottom: '1rem',
                            }}
                        >
                            <div className="px-6 pt-5 pb-3">
                                <div
                                    className="mb-4 flex-shrink-0"
                                    style={{
                                        position: 'relative',
                                        width: '100%',
                                    }}
                                >
                                    <h2
                                        className="text-lg font-bold"
                                        style={{
                                            color: 'var(--text-primary)',
                                            textAlign: 'center',
                                            width: '100%',
                                        }}
                                    >
                                        Login/Auth
                                    </h2>
                                    <div
                                        style={{
                                            position: 'absolute',
                                            right: '0',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <div
                                            style={{ transform: 'scale(1.4)' }}
                                        >
                                            <HealthIcon
                                                status={loginAuthStatus}
                                                noBackground={true}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div
                                className="pb-5"
                                style={{
                                    paddingLeft: '1.5rem',
                                    paddingRight: '1.5rem',
                                }}
                            >
                                <div className="space-y-2.5 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full health-card-scroll">
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Status:
                                        </span>
                                        <span
                                            className="font-semibold capitalize text-right truncate min-w-0 px-2 py-0.5 rounded transition-colors duration-300"
                                            style={{
                                                color:
                                                    loginAuthStatus === 'green'
                                                        ? '#10b981'
                                                        : '#ef4444',
                                                backgroundColor:
                                                    loginAuthStatus === 'green'
                                                        ? 'rgba(16, 185, 129, 0.2)'
                                                        : 'rgba(239, 68, 68, 0.2)',
                                            }}
                                        >
                                            {systemHealth.services.auth}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </>
            ),
        });
    }

    // Workers Card
    if (workersStatus) {
        const workersCardStatus = getWorkersHealthStatus(
            workersStatus.ordersPolling,
            workersStatus.marketFeedWorker,
            workersStatus.tpEngine,
            workersStatus.notifications,
        );
        cards.push({
            id: 'workers',
            name: 'Workers',
            status: workersCardStatus,
            render: () => (
                <>
                    {/* Workers Card */}
                    {workersStatus && (
                        <div
                            className="health-card rounded-xl overflow-hidden flex flex-col max-h-72 transition-all duration-300 hover:scale-[1.02] hover:shadow-lg"
                            style={{
                                backgroundColor: 'var(--bg-card)',
                                width: 'calc(100% - 0.5rem)',
                                maxWidth: 'calc(100% - 0.5rem)',
                                marginLeft: 'auto',
                                marginRight: '0.5rem',
                                marginBottom: '1rem',
                                border: `2px solid ${getBorderColor(workersCardStatus)}`,
                                borderRadius: '0.75rem',
                            }}
                        >
                            <div className="px-6 pt-5 pb-3">
                                <div
                                    className="mb-4 flex-shrink-0"
                                    style={{
                                        position: 'relative',
                                        width: '100%',
                                    }}
                                >
                                    <h2
                                        className="text-lg font-bold"
                                        style={{
                                            color: 'var(--text-primary)',
                                            textAlign: 'center',
                                            width: '100%',
                                        }}
                                    >
                                        Workers
                                    </h2>
                                    <div
                                        style={{
                                            position: 'absolute',
                                            right: '0',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <div
                                            style={{ transform: 'scale(1.4)' }}
                                        >
                                            <HealthIcon
                                                status={workersCardStatus}
                                                noBackground={true}
                                            />
                                        </div>
                                        <div
                                            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${getStatusColor(workersStatus.status)} shadow-lg`}
                                        ></div>
                                    </div>
                                </div>
                            </div>
                            <div
                                className="pb-5"
                                style={{
                                    paddingLeft: '1.5rem',
                                    paddingRight: '1.5rem',
                                }}
                            >
                                <div className="space-y-2.5 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full health-card-scroll">
                                    <div className="flex justify-between items-center gap-2 w-full py-1">
                                        <span
                                            className="flex-shrink-0 font-medium"
                                            style={{
                                                color: 'var(--text-secondary)',
                                            }}
                                        >
                                            Overall Status:
                                        </span>
                                        <span
                                            className="font-semibold capitalize text-right truncate min-w-0 px-2 py-0.5 rounded transition-colors duration-300"
                                            style={{
                                                color:
                                                    workersStatusFlash ===
                                                    'good'
                                                        ? '#10b981'
                                                        : workersStatusFlash ===
                                                            'bad'
                                                          ? '#ef4444'
                                                          : 'var(--text-primary)',
                                                backgroundColor:
                                                    workersStatusFlash ===
                                                    'good'
                                                        ? 'rgba(16, 185, 129, 0.2)'
                                                        : workersStatusFlash ===
                                                            'bad'
                                                          ? 'rgba(239, 68, 68, 0.2)'
                                                          : 'rgba(59, 130, 246, 0.1)',
                                            }}
                                        >
                                            {workersStatus.status}
                                        </span>
                                    </div>
                                    <div
                                        className="mt-3 pt-3 border-t"
                                        style={{
                                            borderColor: 'var(--border-color)',
                                        }}
                                    >
                                        <div className="space-y-2.5">
                                            <div className="flex justify-between items-center gap-2 w-full py-1">
                                                <span
                                                    className="flex-shrink-0 font-medium"
                                                    style={{
                                                        color: 'var(--text-secondary)',
                                                    }}
                                                >
                                                    Orders Polling:
                                                </span>
                                                <span
                                                    className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                                    style={{
                                                        color:
                                                            workersOrdersPollingFlash ===
                                                            'good'
                                                                ? '#10b981'
                                                                : workersOrdersPollingFlash ===
                                                                    'bad'
                                                                  ? '#ef4444'
                                                                  : 'var(--text-primary)',
                                                    }}
                                                >
                                                    {workersStatus.ordersPolling
                                                        .lastHeartbeatAt
                                                        ? formatTimeAgo(
                                                              workersStatus
                                                                  .ordersPolling
                                                                  .lastHeartbeatAt,
                                                          )
                                                        : 'N/A'}
                                                </span>
                                            </div>
                                            <div className="flex justify-between items-center gap-2 w-full py-1">
                                                <span
                                                    className="flex-shrink-0 font-medium"
                                                    style={{
                                                        color: 'var(--text-secondary)',
                                                    }}
                                                >
                                                    Market Feed:
                                                </span>
                                                <span
                                                    className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                                    style={{
                                                        color:
                                                            workersMarketFeedFlash ===
                                                            'good'
                                                                ? '#10b981'
                                                                : workersMarketFeedFlash ===
                                                                    'bad'
                                                                  ? '#ef4444'
                                                                  : 'var(--text-primary)',
                                                    }}
                                                >
                                                    {workersStatus
                                                        .marketFeedWorker
                                                        .lastHeartbeatAt
                                                        ? formatTimeAgo(
                                                              workersStatus
                                                                  .marketFeedWorker
                                                                  .lastHeartbeatAt,
                                                          )
                                                        : 'N/A'}
                                                </span>
                                            </div>
                                            <div className="flex justify-between items-center gap-2 w-full py-1">
                                                <span
                                                    className="flex-shrink-0 font-medium"
                                                    style={{
                                                        color: 'var(--text-secondary)',
                                                    }}
                                                >
                                                    TP Engine:
                                                </span>
                                                <span
                                                    className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                                    style={{
                                                        color:
                                                            workersTpEngineFlash ===
                                                            'good'
                                                                ? '#10b981'
                                                                : workersTpEngineFlash ===
                                                                    'bad'
                                                                  ? '#ef4444'
                                                                  : 'var(--text-primary)',
                                                    }}
                                                >
                                                    {workersStatus.tpEngine
                                                        .lastHeartbeatAt
                                                        ? formatTimeAgo(
                                                              workersStatus
                                                                  .tpEngine
                                                                  .lastHeartbeatAt,
                                                          )
                                                        : 'N/A'}
                                                </span>
                                            </div>
                                            <div className="flex justify-between items-center gap-2 w-full py-1">
                                                <span
                                                    className="flex-shrink-0 font-medium"
                                                    style={{
                                                        color: 'var(--text-secondary)',
                                                    }}
                                                >
                                                    Notifications:
                                                </span>
                                                <span
                                                    className="font-semibold text-right truncate min-w-0 transition-colors duration-300"
                                                    style={{
                                                        color:
                                                            workersNotificationsFlash ===
                                                            'good'
                                                                ? '#10b981'
                                                                : workersNotificationsFlash ===
                                                                    'bad'
                                                                  ? '#ef4444'
                                                                  : 'var(--text-primary)',
                                                    }}
                                                >
                                                    {workersStatus.notifications
                                                        .lastHeartbeatAt
                                                        ? formatTimeAgo(
                                                              workersStatus
                                                                  .notifications
                                                                  .lastHeartbeatAt,
                                                          )
                                                        : 'N/A'}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </>
            ),
        });
    }

    // Sort cards: red first, then Trading (default), then the rest
    const sortedCards = [...cards].sort((a, b) => {
        // Priority order: red > Trading (if not red) > others

        // Both are red - maintain original order
        if (a.status === 'red' && b.status === 'red') {
            return 0;
        }

        // a is red, b is not - a comes first
        if (a.status === 'red' && b.status !== 'red') {
            return -1;
        }

        // b is red, a is not - b comes first
        if (a.status !== 'red' && b.status === 'red') {
            return 1;
        }

        // Neither is red - check if one is Trading
        if (a.isTrading && !b.isTrading) {
            return -1; // Trading comes first among non-red cards
        }

        if (!a.isTrading && b.isTrading) {
            return 1; // Trading comes first among non-red cards
        }

        // Both are non-red and neither is Trading (or both are Trading) - maintain original order
        return 0;
    });

    return (
        <div
            className="system-health-container"
            style={{
                opacity: isKilled ? 0.5 : 1,
                pointerEvents: isKilled ? 'none' : 'auto',
                transition: 'opacity 0.3s ease-in-out',
            }}
        >
            <div className="system-health-content">
                {/* Header Section */}
                <div
                    className="mb-5 pb-4 border-b flex-shrink-0 w-full rounded-lg px-4 py-3"
                    style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-color)',
                    }}
                >
                    <div className="flex items-center gap-2 mb-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></div>
                        <h1
                            className="tracking-tight"
                            style={{
                                color: 'var(--text-tertiary)',
                                fontSize: '1.5rem',
                                fontWeight: 500,
                                textAlign: 'center',
                            }}
                        >
                            System Health
                        </h1>
                    </div>
                    <div className="pl-3.5">
                        <p
                            className="font-medium"
                            style={{
                                color: 'var(--text-secondary)',
                                fontSize: '0.65rem',
                                textAlign: 'center',
                            }}
                        >
                            Last updated at{' '}
                            <span
                                className="font-normal"
                                style={{
                                    color: 'var(--text-tertiary)',
                                    fontSize: '0.6rem',
                                }}
                            >
                                {lastUpdated ? (
                                    formatDateTime(lastUpdated)
                                ) : (
                                    <span className="system-health-placeholder">
                                        Loading...
                                    </span>
                                )}
                            </span>
                        </p>
                    </div>
                </div>

                {/* Health Cards Grid */}
                <div className="flex flex-col gap-10 w-full px-2 md:px-4 lg:px-6 pb-10">
                    {sortedCards.map((card, index) => {
                        const prevCard =
                            index > 0 ? sortedCards[index - 1] : null;
                        const shouldShowSeparator = prevCard !== null;

                        return (
                            <React.Fragment key={card.id}>
                                {shouldShowSeparator && (
                                    <div className="flex items-center justify-center py-2">
                                        <div
                                            className="w-full border-t border-dashed opacity-50"
                                            style={{
                                                borderColor:
                                                    'var(--border-color)',
                                            }}
                                        ></div>
                                    </div>
                                )}
                                {card.render()}
                            </React.Fragment>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
