'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';
import { useWebSocket } from '../contexts/WebSocketContext';
import { MarketData } from './useDhanMarketData';

/**
 * Instrument configuration
 */
export interface InstrumentConfig {
    exchangeSegment: string;
    securityId: number;
}

/**
 * Market data map: "ExchangeSegment:SecurityId" -> MarketData
 */
export type MarketDataMap = Map<string, MarketData>;

/**
 * Hook options
 */
export interface UseMarketDataForOrdersOptions {
    instruments: InstrumentConfig[];
    requestCode?: number; // 15=Ticker, 17=Quote, 21=Full (default: 15)
    autoConnect?: boolean; // Auto-connect on mount (default: true)
    autoSubscribe?: boolean; // Auto-subscribe on connect (default: true)
}

/**
 * Hook return type
 */
export interface UseMarketDataForOrdersReturn {
    // Data
    marketDataMap: MarketDataMap;
    connectionStatus: {
        connected: boolean;
        subscribedCount?: number;
        error?: string;
    };
    isConnected: boolean;

    // Actions
    connect: () => void;
    disconnect: () => void;
    subscribe: () => void;
    unsubscribe: () => void;
    reconnect: () => void;
}

/**
 * Custom hook for managing market data subscriptions for multiple orders
 * Subscribes to unique exchange segments only once
 */
export function useMarketDataForOrders(
    options: UseMarketDataForOrdersOptions,
): UseMarketDataForOrdersReturn {
    const {
        instruments,
        requestCode = 15, // Default to Ticker (15)
        autoConnect = true,
        autoSubscribe = true,
    } = options;

    const { isKilled } = useKillSwitch();
    const { user } = useAuth();
    const { socket, isConnected: isSocketConnected, connectionStatus: wsConnectionStatus } = useWebSocket();

    const [marketDataMap, setMarketDataMap] = useState<MarketDataMap>(
        new Map(),
    );
    const [connectionStatus, setConnectionStatus] = useState<{
        connected: boolean;
        subscribedCount?: number;
        error?: string;
    }>({
        connected: false,
    });

    const listenersSetupRef = useRef(false);
    const subscribedInstrumentsRef = useRef<Set<string>>(new Set());
    const pendingUpdatesRef = useRef<Map<string, MarketData>>(new Map());
    const throttleTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    /**
     * Get unique instruments (deduplicate by exchangeSegment:securityId)
     */
    const getUniqueInstruments = useCallback((): InstrumentConfig[] => {
        const uniqueMap = new Map<string, InstrumentConfig>();

        instruments.forEach((instrument) => {
            if (instrument.exchangeSegment && instrument.securityId) {
                const key = `${instrument.exchangeSegment}:${instrument.securityId}`;
                if (!uniqueMap.has(key)) {
                    uniqueMap.set(key, instrument);
                }
            }
        });

        return Array.from(uniqueMap.values());
    }, [instruments]);

    /**
     * Connect - uses global WebSocket, just sets up listeners
     */
    const connect = useCallback(() => {
        if (isKilled || !socket) {
            return;
        }

        // Update connection status from global socket
        setConnectionStatus({
            connected: isSocketConnected,
            error: wsConnectionStatus.error,
        });

        // Set up listeners only once
        if (!listenersSetupRef.current && socket) {
            console.log('[useMarketDataForOrders] Setting up WebSocket listeners');

            // Handle market data updates with throttling to prevent excessive React re-renders
            const updateMarketData = (payload: MarketData) => {
                if (!payload?.instrument || !payload?.data) {
                    return;
                }

                const key = `${payload.instrument.exchangeSegment}:${payload.instrument.securityId}`;
                pendingUpdatesRef.current.set(key, payload);

                if (!throttleTimeoutRef.current) {
                    throttleTimeoutRef.current = setTimeout(() => {
                        setMarketDataMap((prev) => {
                            const newMap = new Map(prev);
                            let changed = false;

                            pendingUpdatesRef.current.forEach((data, k) => {
                                const existing = newMap.get(k);
                                if (
                                    existing?.data?.lastTradedPrice !== data.data?.lastTradedPrice ||
                                    existing?.data?.lastTradeTime !== data.data?.lastTradeTime
                                ) {
                                    newMap.set(k, data);
                                    changed = true;
                                }
                            });

                            pendingUpdatesRef.current.clear();
                            throttleTimeoutRef.current = null;

                            return changed ? newMap : prev;
                        });
                    }, 250); // 250ms throttle
                }
            };

            socket.on('quote-data', updateMarketData);
            socket.on('ticker-data', updateMarketData);
            socket.on('full-data', updateMarketData);

            // Handle market data events from onAny as fallback
            socket.onAny((eventName: string, ...args: any[]) => {
                if (
                    !['connect', 'disconnect', 'connect_error', 'error'].includes(
                        eventName,
                    ) &&
                    [
                        'ticker-data',
                        'quote-data',
                        'full-data',
                        'market-data',
                    ].includes(eventName)
                ) {
                    if (
                        args[0] &&
                        typeof args[0] === 'object' &&
                        'data' in args[0]
                    ) {
                        updateMarketData(args[0] as MarketData);
                    }
                }
            });

            socket.on('connection-status', (status: any) => {
                setConnectionStatus(status);
            });

            listenersSetupRef.current = true;
        }
    }, [
        isKilled,
        socket,
        isSocketConnected,
        wsConnectionStatus,
    ]);

    /**
     * Unsubscribe from all instruments
     */
    const unsubscribe = useCallback(() => {
        if (!socket || !isSocketConnected) {
            return;
        }

        subscribedInstrumentsRef.current.forEach((key) => {
            const [exchangeSegment, securityIdStr] = key.split(':');
            const securityId = parseInt(securityIdStr, 10);
            if (!isNaN(securityId)) {
                socket.emit('unsubscribe', {
                    exchangeSegment,
                    securityId,
                });
            }
        });
        subscribedInstrumentsRef.current.clear();
    }, [socket, isSocketConnected]);

    /**
     * Subscribe to all unique instruments
     */
    const subscribe = useCallback(() => {
        if (!socket || !isSocketConnected || !user?.id) {
            console.log(
                '[useMarketDataForOrders] ⚠️ Cannot subscribe - socket:',
                !!socket,
                'connected:',
                isSocketConnected,
                'user:',
                !!user?.id,
            );
            return;
        }

        const uniqueInstruments = getUniqueInstruments();
        console.log(
            '[useMarketDataForOrders] 📡 Subscribing to',
            uniqueInstruments.length,
            'instruments',
        );

        uniqueInstruments.forEach((instrument) => {
            const key = `${instrument.exchangeSegment}:${instrument.securityId}`;
            if (!subscribedInstrumentsRef.current.has(key)) {
                const subscribeData = {
                    userId: user.id,
                    exchangeSegment: instrument.exchangeSegment,
                    securityId: instrument.securityId,
                    requestCode: requestCode,
                };
                console.log(
                    '[useMarketDataForOrders] 📡 Emitting subscribe for:',
                    key,
                );
                socket.emit('subscribe', subscribeData);
                subscribedInstrumentsRef.current.add(key);
            }
        });

        console.log(
            '[useMarketDataForOrders] ✅ Subscribed to',
            subscribedInstrumentsRef.current.size,
            'total instruments',
        );
    }, [socket, isSocketConnected, getUniqueInstruments, user?.id, requestCode]);

    /**
     * Disconnect - just unsubscribe, don't disconnect global socket
     */
    const disconnect = useCallback(() => {
        // Inline unsubscribe logic to avoid circular dependency
        if (socket && isSocketConnected) {
            subscribedInstrumentsRef.current.forEach((key) => {
                const [exchangeSegment, securityIdStr] = key.split(':');
                const securityId = parseInt(securityIdStr, 10);
                if (!isNaN(securityId)) {
                    socket.emit('unsubscribe', {
                        exchangeSegment,
                        securityId,
                    });
                }
            });
            subscribedInstrumentsRef.current.clear();
        }
        setConnectionStatus({ connected: false });
    }, [socket, isSocketConnected]);

    /**
     * Reconnect - just resubscribe
     */
    const reconnect = useCallback(() => {
        unsubscribe();
        setTimeout(() => {
            subscribe();
        }, 1000);
    }, [subscribe, unsubscribe]);

    /**
     * Auto-connect on mount and when instruments change
     */
    useEffect(() => {
        if (isKilled) {
            disconnect();
            return;
        }

        if (autoConnect) {
            // Set up listeners first
            connect();
        }

        return () => {
            // Unsubscribe on unmount, but don't disconnect global socket
            unsubscribe();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoConnect, isKilled, connect, unsubscribe]);

    /**
     * Auto-subscribe when socket connects and instruments are available
     */
    useEffect(() => {
        if (!autoSubscribe || !isSocketConnected || !user?.id || isKilled) {
            return;
        }

        const uniqueInstruments = getUniqueInstruments();
        if (uniqueInstruments.length > 0) {
            // Use a small delay to ensure socket is ready
            const timeoutId = setTimeout(() => {
                subscribe();
            }, 100);

            return () => {
                clearTimeout(timeoutId);
            };
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoSubscribe, isSocketConnected, instruments, user?.id, isKilled, subscribe]);

    // Update connection status from global socket
    useEffect(() => {
        setConnectionStatus({
            connected: isSocketConnected,
            error: wsConnectionStatus.error,
        });
    }, [isSocketConnected, wsConnectionStatus.error]);

    return {
        marketDataMap,
        connectionStatus,
        isConnected: connectionStatus.connected || isSocketConnected,
        connect,
        disconnect,
        subscribe,
        unsubscribe,
        reconnect,
    };
}
