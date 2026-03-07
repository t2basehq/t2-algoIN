'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { waitForBackendReady } from '../utils/backendReady';
import { apiFetch } from '../lib/apiClient';


/**
 * System Health Data Types
 */
export interface SystemHealth {
    status: 'operational' | 'degraded' | 'down';
    uptimeSeconds: number;
    cpuPercent: number;
    memoryMB: number;
    environment: string;
    lastUpdated: string;
    services: {
        auth: 'ok' | 'error';
        database: 'ok' | 'error';
        market_ws: 'connected' | 'stale' | 'disconnected';
        trading_api: 'ok' | 'warning' | 'down';
        notifications: 'ok' | 'error';
    };
}

export interface WebSocketStatus {
    connected: boolean;
    lastTickAt: string | null;
    lastTickAgeSeconds: number;
    subscribedSymbolsCount: number;
    reconnectsLastHour: number;
    status: 'operational' | 'stale' | 'reconnecting' | 'down';
}

export interface DatabaseStatus {
    connected: boolean;
    latencyMs: number;
    lastReadSuccessAt: string | null;
    lastWriteSuccessAt: string | null;
    status: 'operational' | 'degraded' | 'down';
}

export interface TradingStatus {
    broker: string;
    restReachable: boolean;
    lastRestLatencyMs: number;
    lastRestSuccessAt: string | null;
    lastError: string | null;
    tokenValid: boolean;
    rateLimited: boolean;
    status: 'operational' | 'warning' | 'down';
}

export interface WorkerStatus {
    lastHeartbeatAt: string | null;
    lastCycleMs: number | null;
    status: 'operational' | 'degraded' | 'down' | 'idle';
    // Legacy fields for backward compatibility (mapped from lastHeartbeatAt)
    lastTickAt?: string | null;
    lastCompareAt?: string | null;
    lastDispatchAt?: string | null;
}

export interface WorkersStatus {
    ordersPolling: WorkerStatus;
    marketFeedWorker: WorkerStatus;
    tpEngine: WorkerStatus;
    notifications: WorkerStatus;
    status: 'operational' | 'degraded' | 'down';
}

export interface UseSystemHealthReturn {
    systemHealth: SystemHealth | null;
    webSocketStatus: WebSocketStatus | null;
    databaseStatus: DatabaseStatus | null;
    tradingStatus: TradingStatus | null;
    workersStatus: WorkersStatus | null;
    isLoading: boolean;
    error: string | null;
    lastUpdated: Date | null;
    refetch: () => Promise<void>;
}

const API_BASE = '/api/v1';

/**
 * Custom hook for system health monitoring
 * Polls health endpoints every 30-60 seconds
 */
export function useSystemHealth(): UseSystemHealthReturn {
    const { isKilled } = useKillSwitch();
    const [systemHealth, setSystemHealth] = useState<SystemHealth | null>(null);
    const [webSocketStatus, setWebSocketStatus] = useState<WebSocketStatus | null>(null);
    const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus | null>(null);
    const [tradingStatus, setTradingStatus] = useState<TradingStatus | null>(null);
    const [workersStatus, setWorkersStatus] = useState<WorkersStatus | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

    const fetchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const isFetchingRef = useRef(false);
    const intervalRef = useRef<NodeJS.Timeout | null>(null);

    /**
     * Fetch all health endpoints with staggered delays
     */
    const fetchHealthData = useCallback(async () => {
        // Don't fetch if kill switch is active
        if (isKilled) {
            return;
        }

        if (isFetchingRef.current) {
            return; // Prevent concurrent fetches
        }

        isFetchingRef.current = true;
        setIsLoading(true);
        setError(null);

        try {
            // Fetch all endpoints with staggered delays to avoid bursts
            const fetchWithDelay = (url: string, delay: number): Promise<Response> => {
                return new Promise((resolve) => {
                    setTimeout(async () => {
                        try {
                            const response = await apiFetch(url);
                            resolve(response);
                        } catch (error) {
                            resolve({ ok: false, status: 500 } as Response);
                        }
                    }, delay);
                });
            };

            const [healthRes, wsRes, dbRes, tradingRes, workersRes] = await Promise.allSettled([
                apiFetch(`${API_BASE}/system/health`),
                fetchWithDelay(`${API_BASE}/system/websocket/status`, 100),
                fetchWithDelay(`${API_BASE}/database/status`, 200),
                fetchWithDelay(`${API_BASE}/trading/status`, 300),
                fetchWithDelay(`${API_BASE}/system/workers/status`, 400),
            ]);

            // Process system health
            if (healthRes.status === 'fulfilled' && healthRes.value.ok) {
                const data = await healthRes.value.json();
                setSystemHealth(data);
            }

            // Process WebSocket status
            if (wsRes.status === 'fulfilled' && wsRes.value.ok) {
                const data = await wsRes.value.json();
                setWebSocketStatus(data);
            }

            // Process database status
            if (dbRes.status === 'fulfilled' && dbRes.value.ok) {
                const data = await dbRes.value.json();
                setDatabaseStatus(data);
            }

            // Process trading status
            if (tradingRes.status === 'fulfilled' && tradingRes.value.ok) {
                const data = await tradingRes.value.json();
                setTradingStatus(data);
            }

            // Process workers status
            if (workersRes.status === 'fulfilled' && workersRes.value.ok) {
                const data = await workersRes.value.json();
                setWorkersStatus(data);
            }

            setLastUpdated(new Date());
        } catch (err: any) {
            setError(err.message || 'Failed to fetch health data');
            console.error('[useSystemHealth] Error fetching health data:', err);
        } finally {
            setIsLoading(false);
            isFetchingRef.current = false;
        }
    }, []);

    /**
     * Refetch health data manually
     */
    const refetch = useCallback(async () => {
        // Don't refetch if kill switch is active
        if (isKilled) {
            return;
        }
        await fetchHealthData();
    }, [fetchHealthData, isKilled]);

    /**
     * Set up polling
     */
    useEffect(() => {
        // Clear any existing interval
        if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
        }

        let isActive = true;

        const startPolling = async () => {
            const isReady = await waitForBackendReady();
            if (!isActive || isKilled) return;

            if (isReady) {
                // Initial fetch
                fetchHealthData();

                // Poll every 45 seconds (staggered between 30-60s as per spec)
                intervalRef.current = setInterval(() => {
                    fetchHealthData();
                }, 45000);
            }
        };

        startPolling();

        return () => {
            isActive = false;
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
            if (fetchTimeoutRef.current) {
                clearTimeout(fetchTimeoutRef.current);
            }
        };
    }, [fetchHealthData, isKilled]);

    return {
        systemHealth,
        webSocketStatus,
        databaseStatus,
        tradingStatus,
        workersStatus,
        isLoading,
        error,
        lastUpdated,
        refetch,
    };
}

