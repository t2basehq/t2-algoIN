'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useSystemHealth } from '../hooks/useSystemHealth';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import SystemHealthRow, { StatusType, Vital } from './SystemHealthRow';
import SystemHealthModal from './SystemHealthModal';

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
    ordersPolling: { lastHeartbeatAt: string | null; status?: string },
    marketFeedWorker: { lastHeartbeatAt: string | null; status?: string },
    tpEngine: { lastHeartbeatAt: string | null; status?: string },
    notifications: { lastHeartbeatAt: string | null; status?: string },
): 'green' | 'yellow' | 'red' {
    // Check each worker - if it has a recent heartbeat, it's working
    // Consider a worker working if it has a heartbeat within the last 5 minutes (300 seconds)
    const now = Date.now();
    const fiveMinutesAgo = now - 300000; // 5 minutes in milliseconds

    // Orders Polling: if status is 'idle', it's not an error - it's just not polling any users
    // Treat 'idle' as working (not an error state)
    const isOrdersPollingWorking = ordersPolling.status === 'idle'
        ? true // Idle is fine - no users to poll
        : ordersPolling.lastHeartbeatAt
        ? new Date(ordersPolling.lastHeartbeatAt).getTime() > fiveMinutesAgo
        : false;

    const isMarketFeedWorking = marketFeedWorker.lastHeartbeatAt
        ? new Date(marketFeedWorker.lastHeartbeatAt).getTime() > fiveMinutesAgo
        : false;

    // TP Engine: if status is 'idle', it's not an error - it's just not monitoring anything
    // Treat 'idle' as working (not an error state)
    const isTpEngineWorking = tpEngine.status === 'idle' 
        ? true // Idle is fine - no orders to monitor
        : tpEngine.lastHeartbeatAt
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
 * Map status string to StatusType
 */
function mapStatusToType(status: string): StatusType {
    const statusLower = status.toLowerCase();
    if (
        statusLower === 'operational' ||
        statusLower === 'ok' ||
        statusLower === 'connected' ||
        statusLower === 'idle' // 'idle' is not an error - it means not monitoring anything
    ) {
        return 'operational';
    }
    if (
        statusLower === 'degraded' ||
        statusLower === 'warning' ||
        statusLower === 'stale'
    ) {
        return 'degraded';
    }
    return 'down';
}

/**
 * Color value helper - returns color based on thresholds
 */
function colorValue(params: {
    value: number;
    warn?: number;
    danger?: number;
}): 'normal' | 'warn' | 'danger' {
    const { value, warn, danger } = params;
    if (danger !== undefined && value >= danger) return 'danger';
    if (warn !== undefined && value >= warn) return 'warn';
    return 'normal';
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

    // State for modal
    const [selectedRow, setSelectedRow] = useState<RowData | null>(null);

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

    // Build rows for each service
    type RowData = {
        icon: string;
        title: string;
        status: StatusType;
        statusColor: 'green' | 'yellow' | 'red';
        updatedAt: Date | null;
        vitals: Vital[];
        rawData?: any;
    };

    const rows: RowData[] = [];

    // Trading Row (first in order per spec)
    if (tradingStatus) {
        const tradingCardStatus = getTradingHealthStatus(
            tradingStatus.status,
            tradingStatus.restReachable,
            tradingStatus.lastRestLatencyMs,
            tradingStatus.tokenValid,
        );
        const tradingVitals: Vital[] = [
            {
                key: 'trading-latency',
                label: 'REST Latency',
                value: tradingStatus.lastRestLatencyMs, // Use numeric value for change detection
                color: colorValue({
                    value: tradingStatus.lastRestLatencyMs,
                    warn: 1000,
                    danger: 2000,
                }),
                isGoodChange: (oldVal, newVal) =>
                    (newVal as number) < (oldVal as number), // Lower is better
            },
            {
                key: 'trading-last-success',
                label: 'Last REST Success',
                value: tradingStatus.lastRestSuccessAt
                    ? formatTimeAgo(tradingStatus.lastRestSuccessAt)
                    : 'N/A',
            },
            {
                key: 'trading-token-valid',
                label: 'Token Valid',
                value: tradingStatus.tokenValid ? 'Yes' : 'No',
                color: tradingStatus.tokenValid ? 'normal' : 'danger',
                isGoodChange: (oldVal, newVal) =>
                    newVal === 'Yes' && oldVal === 'No',
            },
            {
                key: 'trading-rate-limited',
                label: 'Rate Limited',
                value: tradingStatus.rateLimited ? 'Yes' : 'No',
                color: tradingStatus.rateLimited ? 'warn' : 'normal',
                isGoodChange: (oldVal, newVal) =>
                    newVal === 'No' && oldVal === 'Yes', // Not rate limited is good
            },
        ];
        if (tradingStatus.lastError) {
            tradingVitals.push({
                label: 'Last Error',
                value:
                    tradingStatus.lastError.substring(0, 30) +
                    (tradingStatus.lastError.length > 30 ? '...' : ''),
                color: 'danger',
            });
        }
        const tradingRow: RowData = {
            icon: '⚡',
            title: 'Trading',
            status: mapStatusToType(tradingStatus.status),
            statusColor: tradingCardStatus,
            updatedAt: tradingStatus.lastRestSuccessAt
                ? new Date(tradingStatus.lastRestSuccessAt)
                : lastUpdated,
            vitals: tradingVitals,
            rawData: tradingStatus,
        };
        rows.push(tradingRow);
    }

    // Market Data Row
    if (webSocketStatus) {
        const marketDataStatus = getMarketDataHealthStatus(
            webSocketStatus.status,
            webSocketStatus.connected,
        );
        const marketDataVitals: Vital[] = [
            {
                key: 'market-connected',
                label: 'Connected',
                value: webSocketStatus.connected ? 'Yes' : 'No',
                color: webSocketStatus.connected ? 'normal' : 'danger',
                isGoodChange: (oldVal, newVal) =>
                    newVal === 'Yes' && oldVal === 'No',
            },
            {
                key: 'market-tick-age',
                label: 'Last Tick Age',
                value: webSocketStatus.lastTickAgeSeconds, // Use numeric value
                color: colorValue({
                    value: webSocketStatus.lastTickAgeSeconds,
                    warn: 30,
                    danger: 60,
                }),
                isGoodChange: (oldVal, newVal) =>
                    (newVal as number) < (oldVal as number), // Lower is better
            },
            {
                key: 'market-symbols',
                label: 'Subscribed Symbols',
                value: webSocketStatus.subscribedSymbolsCount, // Use numeric value
            },
            {
                key: 'market-reconnects',
                label: 'Reconnects (1h)',
                value: webSocketStatus.reconnectsLastHour, // Use numeric value
                color:
                    webSocketStatus.reconnectsLastHour > 0 ? 'warn' : 'normal',
                isGoodChange: (oldVal, newVal) =>
                    (newVal as number) < (oldVal as number), // Lower is better
            },
        ];
        const marketDataRow: RowData = {
            icon: '📡',
            title: 'Market Data',
            status: mapStatusToType(webSocketStatus.status),
            statusColor: marketDataStatus,
            updatedAt: webSocketStatus.lastTickAt
                ? new Date(webSocketStatus.lastTickAt)
                : lastUpdated,
            vitals: marketDataVitals,
            rawData: webSocketStatus,
        };
        rows.push(marketDataRow);
    }

    // Database Row
    if (databaseStatus) {
        const databaseCardStatus = getDatabaseHealthStatus(
            databaseStatus.status,
            databaseStatus.connected,
            databaseStatus.latencyMs,
        );
        const databaseVitals: Vital[] = [
            {
                key: 'db-connected',
                label: 'Connected',
                value: databaseStatus.connected ? 'Yes' : 'No',
                color: databaseStatus.connected ? 'normal' : 'danger',
                isGoodChange: (oldVal, newVal) =>
                    newVal === 'Yes' && oldVal === 'No',
            },
            {
                key: 'db-latency',
                label: 'Latency',
                value: databaseStatus.latencyMs, // Use numeric value
                color: colorValue({
                    value: databaseStatus.latencyMs,
                    warn: 1000,
                    danger: 2000,
                }),
                isGoodChange: (oldVal, newVal) =>
                    (newVal as number) < (oldVal as number), // Lower is better
            },
            {
                key: 'db-last-read',
                label: 'Last Read',
                value: databaseStatus.lastReadSuccessAt
                    ? formatTimeAgo(databaseStatus.lastReadSuccessAt)
                    : 'N/A',
            },
            {
                key: 'db-last-write',
                label: 'Last Write',
                value: databaseStatus.lastWriteSuccessAt
                    ? formatTimeAgo(databaseStatus.lastWriteSuccessAt)
                    : 'N/A',
            },
        ];
        const databaseRow: RowData = {
            icon: '🗄️',
            title: 'Database',
            status: mapStatusToType(databaseStatus.status),
            statusColor: databaseCardStatus,
            updatedAt: databaseStatus.lastWriteSuccessAt
                ? new Date(databaseStatus.lastWriteSuccessAt)
                : lastUpdated,
            vitals: databaseVitals,
            rawData: databaseStatus,
        };
        rows.push(databaseRow);
    }

    // Workers Row
    if (workersStatus) {
        const workersCardStatus = getWorkersHealthStatus(
            workersStatus.ordersPolling,
            workersStatus.marketFeedWorker,
            workersStatus.tpEngine,
            workersStatus.notifications,
        );
        const workersVitals: Vital[] = [];
        // ALWAYS show Orders Polling Watchdog status
        const isOrdersPollingHealthy = workersStatus.ordersPolling.status === 'operational' || workersStatus.ordersPolling.status === 'idle';
        workersVitals.push({
            key: 'worker-orders-polling',
            label: 'Orders Watchdog',
            value: isOrdersPollingHealthy
                ? 'Healthy'
                : (workersStatus.ordersPolling.lastHeartbeatAt ? formatTimeAgo(workersStatus.ordersPolling.lastHeartbeatAt) : 'Down'),
            color: isOrdersPollingHealthy ? 'normal' : 'danger',
            isGoodChange: (oldVal, newVal) => newVal === 'Healthy' && oldVal !== 'Healthy',
        });

        if (workersStatus.marketFeedWorker.status !== 'operational') {
            workersVitals.push({
                key: 'worker-market-feed',
                label: 'Market Feed',
                value: workersStatus.marketFeedWorker.lastHeartbeatAt
                    ? formatTimeAgo(
                          workersStatus.marketFeedWorker.lastHeartbeatAt,
                      )
                    : 'N/A',
                color: 'danger',
            });
        }
        // Only show TP Engine as an issue if it's not operational AND not idle
        // 'idle' means no orders are being monitored, which is fine
        if (workersStatus.tpEngine.status !== 'operational' && workersStatus.tpEngine.status !== 'idle') {
            workersVitals.push({
                key: 'worker-tp-engine',
                label: 'TP Engine',
                value: workersStatus.tpEngine.lastHeartbeatAt
                    ? formatTimeAgo(workersStatus.tpEngine.lastHeartbeatAt)
                    : 'N/A',
                color: 'danger',
            });
        }
        if (workersStatus.notifications.status !== 'operational') {
            workersVitals.push({
                key: 'worker-notifications',
                label: 'Notifications',
                value: workersStatus.notifications.lastHeartbeatAt
                    ? formatTimeAgo(workersStatus.notifications.lastHeartbeatAt)
                    : 'N/A',
                color: 'danger',
            });
        }
        // If all operational, show a summary
        if (workersVitals.length === 0) {
            workersVitals.push({
                key: 'workers-all',
                label: 'All Workers',
                value: 'Operational',
            });
        }
        const workersRow: RowData = {
            icon: '🔧',
            title: 'Workers',
            status: mapStatusToType(workersStatus.status),
            statusColor: workersCardStatus,
            updatedAt: lastUpdated,
            vitals: workersVitals,
            rawData: workersStatus,
        };
        rows.push(workersRow);
    }

    // System Row
    if (systemHealth) {
        const systemCardStatus = getSystemHealthStatus(
            systemHealth.status,
            systemHealth.uptimeSeconds,
            systemHealth.memoryMB,
        );
        const systemVitals: Vital[] = [
            {
                key: 'system-uptime',
                label: 'Uptime',
                value: systemHealth.uptimeSeconds, // Use numeric value
                isGoodChange: (oldVal, newVal) =>
                    (newVal as number) > (oldVal as number), // Higher is better
            },
            {
                key: 'system-cpu',
                label: 'CPU',
                value: systemHealth.cpuPercent, // Use numeric value
                color: colorValue({
                    value: systemHealth.cpuPercent,
                    warn: 80,
                    danger: 95,
                }),
                isGoodChange: (oldVal, newVal) =>
                    (newVal as number) < (oldVal as number), // Lower is better
            },
            {
                key: 'system-memory',
                label: 'Memory',
                value: systemHealth.memoryMB, // Use numeric value
                color: colorValue({
                    value: systemHealth.memoryMB,
                    warn: 8192,
                    danger: 16384,
                }),
                isGoodChange: (oldVal, newVal) =>
                    (newVal as number) < (oldVal as number), // Lower is better
            },
            {
                key: 'system-environment',
                label: 'Environment',
                value: systemHealth.environment || 'N/A',
            },
        ];
        const systemRow: RowData = {
            icon: '💻',
            title: 'System',
            status: mapStatusToType(systemHealth.status),
            statusColor: systemCardStatus,
            updatedAt: systemHealth.lastUpdated
                ? new Date(systemHealth.lastUpdated)
                : lastUpdated,
            vitals: systemVitals,
            rawData: systemHealth,
        };
        rows.push(systemRow);
    }

    // Legacy card building code removed - using row-based UI instead

    // Define default order for cards
    const defaultOrder = [
        'Trading',
        'Market Data',
        'Database',
        'Workers',
        'System',
    ];

    // Step 1: Sort rows - red cards first, then maintain default order
    const sortedRows = [...rows].sort((a, b) => {
        const aIsRed = a.statusColor === 'red';
        const bIsRed = b.statusColor === 'red';

        // If both are red or both are not red, maintain default order
        if (aIsRed === bIsRed) {
            const aIndex = defaultOrder.indexOf(a.title);
            const bIndex = defaultOrder.indexOf(b.title);
            // If both found in default order, sort by index
            if (aIndex !== -1 && bIndex !== -1) {
                return aIndex - bIndex;
            }
            // If one not found, keep original order
            return 0;
        }

        // If only one is red, red comes first
        if (aIsRed) return -1;
        if (bIsRed) return 1;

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
                    <div
                        className="flex items-center justify-center mb-2 w-full"
                        style={{ display: 'flex' }}
                    >
                        <div
                            className="flex items-center gap-2"
                            style={{ display: 'flex', flexShrink: 0 }}
                        >
                            <div
                                className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"
                                style={{ flexShrink: 0 }}
                            ></div>
                            <h1
                                className="tracking-tight"
                                style={{
                                    color: 'var(--text-tertiary)',
                                    fontSize: '1.5rem',
                                    fontWeight: 500,
                                    margin: 0,
                                    padding: 0,
                                    whiteSpace: 'nowrap',
                                    display: 'inline-block',
                                    marginLeft: '20%',
                                }}
                            >
                                System Health
                            </h1>
                            <button
                                onClick={() => window.location.reload()}
                                className="flex items-center justify-center p-1.5 rounded-md transition-all duration-200"
                                style={{
                                    backgroundColor: 'transparent',
                                    color: 'var(--text-secondary)',
                                    cursor: 'pointer',
                                    flexShrink: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    border: 'none',
                                    padding: '6px',
                                    marginLeft: '8px',
                                }}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.backgroundColor =
                                        'var(--bg-hover)';
                                    e.currentTarget.style.color =
                                        'var(--text-primary)';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.backgroundColor =
                                        'transparent';
                                    e.currentTarget.style.color =
                                        'var(--text-secondary)';
                                }}
                                title="Refresh page"
                                aria-label="Refresh page"
                            >
                                <svg
                                    width="18"
                                    height="18"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                                    <path d="M21 3v5h-5" />
                                    <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
                                    <path d="M3 21v-5h5" />
                                </svg>
                            </button>
                        </div>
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

                {/* Health Rows */}
                <div className="flex flex-col w-full px-2 md:px-4 lg:px-6 pb-10">
                    {sortedRows.map((row, index) => (
                        <SystemHealthRow
                            key={`${row.title}-${index}`}
                            icon={row.icon}
                            title={row.title}
                            status={row.status}
                            updatedAt={row.updatedAt}
                            vitals={row.vitals}
                            rawData={row.rawData}
                            onClick={() => setSelectedRow(row)}
                        />
                    ))}
                </div>
            </div>

            {/* Modal */}
            <SystemHealthModal
                isOpen={!!selectedRow}
                onClose={() => setSelectedRow(null)}
                icon={selectedRow?.icon || ''}
                title={selectedRow?.title || ''}
                status={selectedRow?.status || 'down'}
                updatedAt={selectedRow?.updatedAt || null}
                vitals={selectedRow?.vitals || []}
                rawData={selectedRow?.rawData}
            />
        </div>
    );
}
