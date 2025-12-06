'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';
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

    const socketRef = useRef<Socket | null>(null);
    const listenersSetupRef = useRef(false);
    const subscribedInstrumentsRef = useRef<Set<string>>(new Set());

    /**
     * Get WebSocket URL
     */
    const getSocketUrl = useCallback(() => {
        if (typeof window !== 'undefined') {
            const protocol =
                window.location.protocol === 'https:' ? 'https:' : 'http:';
            const host = window.location.hostname;
            const port = process.env.NODE_ENV === 'production' ? '' : ':3000';
            return `${protocol}//${host}${port}`;
        }
        return 'http://localhost:3000';
    }, []);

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
     * Connect to WebSocket server
     */
    const connect = useCallback(() => {
        if (isKilled) {
            return;
        }

        if (socketRef.current?.connected && listenersSetupRef.current) {
            return;
        }

        if (socketRef.current && !socketRef.current.connected) {
            socketRef.current.removeAllListeners();
            socketRef.current = null;
            listenersSetupRef.current = false;
        }

        const url = getSocketUrl();
        const socketUrl = url.includes('3001')
            ? url.replace(':3001', ':3000')
            : url;
        const namespace = '/market';

        console.log(
            '[useMarketDataForOrders] Connecting to WebSocket:',
            `${socketUrl}${namespace}`,
        );

        const socket = io(`${socketUrl}${namespace}`, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
            reconnectionAttempts: 5,
        });

        socket.on('connect', () => {
            console.log(
                '[useMarketDataForOrders] ✅ WebSocket connected successfully',
            );
            setConnectionStatus({ connected: true });

            // Auto-subscribe if enabled - use a small delay to ensure connection is fully established
            if (autoSubscribe && user?.id) {
                setTimeout(() => {
                    const uniqueInstruments = getUniqueInstruments();
                    console.log(
                        '[useMarketDataForOrders] 📡 Auto-subscribing to',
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
                        '[useMarketDataForOrders] ✅ Auto-subscribed to',
                        subscribedInstrumentsRef.current.size,
                        'instruments',
                    );
                }, 100);
            }
        });

        socket.on('disconnect', (reason) => {
            console.log(
                '[useMarketDataForOrders] ❌ WebSocket disconnected. Reason:',
                reason,
            );
            setConnectionStatus({ connected: false });
            subscribedInstrumentsRef.current.clear();
        });

        socket.on('connect_error', (error: any) => {
            console.error(
                '[useMarketDataForOrders] ❌ WebSocket connection error:',
                error?.message || error,
            );
            const errorMessage =
                error?.message ||
                (typeof error === 'string' ? error : String(error)) ||
                'Connection error occurred';
            setConnectionStatus({
                connected: false,
                error: errorMessage,
            });
        });

        socket.on('connection-status', (status: any) => {
            setConnectionStatus(status);
        });

        // Handle market data updates
        const updateMarketData = (payload: MarketData) => {
            if (!payload?.instrument || !payload?.data) {
                return;
            }

            const key = `${payload.instrument.exchangeSegment}:${payload.instrument.securityId}`;

            setMarketDataMap((prev) => {
                const newMap = new Map(prev);
                // Only update if data actually changed
                const existing = newMap.get(key);
                if (
                    existing?.data?.lastTradedPrice ===
                        payload.data?.lastTradedPrice &&
                    existing?.data?.lastTradeTime ===
                        payload.data?.lastTradeTime
                ) {
                    return prev; // No change, return previous map
                }
                newMap.set(key, payload);
                return newMap;
            });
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

        socket.on('error', (error: any) => {
            console.error(
                '[useMarketDataForOrders] ❌ WebSocket error event:',
                error?.message || error,
            );
            let errorMessage = 'Connection error occurred';
            if (error) {
                if (typeof error === 'string') {
                    errorMessage = error;
                } else if (error?.message) {
                    errorMessage = error.message;
                }
            }
            setConnectionStatus({
                connected: socket.connected,
                error: errorMessage,
            });
        });

        socketRef.current = socket;
        listenersSetupRef.current = true;
    }, [
        getSocketUrl,
        isKilled,
        user?.id,
        autoSubscribe,
        requestCode,
        getUniqueInstruments,
    ]);

    /**
     * Disconnect from WebSocket server
     */
    const disconnect = useCallback(() => {
        if (socketRef.current) {
            console.log(
                '[useMarketDataForOrders] 🔌 Disconnecting WebSocket...',
            );
            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
            socketRef.current = null;
            listenersSetupRef.current = false;
            subscribedInstrumentsRef.current.clear();
            setConnectionStatus({ connected: false });
            console.log('[useMarketDataForOrders] ✅ WebSocket disconnected');
        }
    }, []);

    /**
     * Subscribe to all unique instruments
     */
    const subscribe = useCallback(() => {
        const socket = socketRef.current;
        if (!socket || !socket.connected || !user?.id) {
            console.log(
                '[useMarketDataForOrders] ⚠️ Cannot subscribe - socket:',
                !!socket,
                'connected:',
                socket?.connected,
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
    }, [getUniqueInstruments, user?.id, requestCode]);

    /**
     * Unsubscribe from all instruments
     */
    const unsubscribe = useCallback(() => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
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
    }, []);

    /**
     * Reconnect to WebSocket server
     */
    const reconnect = useCallback(() => {
        disconnect();
        setTimeout(() => {
            connect();
        }, 1000);
    }, [connect, disconnect]);

    /**
     * Auto-connect on mount and when instruments change
     */
    useEffect(() => {
        if (isKilled) {
            disconnect();
            return;
        }

        if (autoConnect) {
            const uniqueInstruments = getUniqueInstruments();
            if (uniqueInstruments.length > 0) {
                if (socketRef.current?.connected) {
                    // Already connected, just resubscribe with new instruments
                    // Use a small delay to ensure socket is ready
                    setTimeout(() => {
                        subscribe();
                    }, 50);
                } else {
                    // Not connected, connect first
                    connect();
                }
            }
        }

        return () => {
            // Only disconnect on unmount
            if (socketRef.current) {
                disconnect();
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoConnect, instruments, isKilled]);

    return {
        marketDataMap,
        connectionStatus,
        isConnected: connectionStatus.connected,
        connect,
        disconnect,
        subscribe,
        unsubscribe,
        reconnect,
    };
}
