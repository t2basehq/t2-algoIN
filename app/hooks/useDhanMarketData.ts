'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';

/**
 * Market data from DhanHQ
 */
export interface MarketData {
    instrument: {
        exchangeSegment: string;
        securityId: number;
    };
    data: {
        lastTradedPrice: number;
        lastTradeTime: number;
        lastTradedQuantity?: number;
        averageTradePrice?: number;
        volume?: number;
        totalSellQuantity?: number;
        totalBuyQuantity?: number;
        dayOpen?: number;
        dayClose?: number;
        dayHigh?: number;
        dayLow?: number;
        openInterest?: number;
        marketDepth?: any[];
    };
}

/**
 * Connection status
 */
export interface ConnectionStatus {
    connected: boolean;
    subscribedCount?: number;
    error?: string;
}

/**
 * Hook options
 */
export interface UseDhanMarketDataOptions {
    symbol?: string;
    exchangeSegment?: string;
    securityId?: number;
    requestCode?: number; // 15=Ticker, 17=Quote, 21=Full, 23=Market Depth (default: 15)
    autoConnect?: boolean; // Auto-connect on mount (default: true)
    autoSubscribe?: boolean; // Auto-subscribe on connect (default: true)
}

/**
 * Hook return type
 */
export interface UseDhanMarketDataReturn {
    // Data
    marketData: MarketData | null;
    connectionStatus: ConnectionStatus;
    isConnected: boolean;
    isSubscribed: boolean;

    // Actions
    connect: () => void;
    disconnect: () => void;
    subscribe: (options?: UseDhanMarketDataOptions) => void;
    unsubscribe: () => void;
    reconnect: () => void;
}

/**
 * Custom hook for DhanHQ real-time market data via WebSocket
 *
 * @example
 * ```tsx
 * const { marketData, connectionStatus, isConnected } = useDhanMarketData({
 *   symbol: 'CRUDEOIL',
 *   autoConnect: true,
 *   autoSubscribe: true,
 * });
 * ```
 */
export function useDhanMarketData(
    options: UseDhanMarketDataOptions = {},
): UseDhanMarketDataReturn {
    const {
        symbol,
        exchangeSegment,
        securityId,
        requestCode = 15, // Default to Ticker (15)
        autoConnect = true,
        autoSubscribe = true,
    } = options;

    const { isKilled } = useKillSwitch();
    const { user } = useAuth();

    const [marketData, setMarketData] = useState<MarketData | null>(null);
    const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>({
        connected: false,
    });
    const [isSubscribed, setIsSubscribed] = useState(false);

    const socketRef = useRef<Socket | null>(null);
    const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const reconnectAttemptsRef = useRef(0);
    const maxReconnectAttempts = 5;
    const listenersSetupRef = useRef(false); // Track if event listeners are set up

    /**
     * Get WebSocket URL
     * Socket.IO uses http/https URLs, not ws/wss
     */
    const getSocketUrl = useCallback(() => {
        // In production, use the backend URL
        // In development, backend runs on port 3000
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
     * Connect to WebSocket server
     */
    const connect = useCallback(() => {
        // Don't connect if killswitch is active
        if (isKilled) {
            return;
        }

        // If already connected and listeners are set up, don't reconnect
        if (socketRef.current?.connected && listenersSetupRef.current) {
            return;
        }

        // If socket exists but not connected, clean it up first
        if (socketRef.current && !socketRef.current.connected) {
            socketRef.current.removeAllListeners();
            socketRef.current = null;
            listenersSetupRef.current = false;
        }

        const url = getSocketUrl();
        // Backend WebSocket server runs on port 3000 (not 3001)
        // Socket.IO automatically handles the namespace from the URL path
        const socketUrl = url.includes('3001')
            ? url.replace(':3001', ':3000')
            : url;
        const namespace = '/market';

        const socket = io(`${socketUrl}${namespace}`, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
            reconnectionAttempts: maxReconnectAttempts,
        });

        socket.on('connect', () => {
            setConnectionStatus({ connected: true });
            reconnectAttemptsRef.current = 0;

            // Auto-subscribe if enabled
            if (autoSubscribe && user?.id) {
                const subscribeData: any = {
                    userId: user.id, // Include user ID for authentication
                    requestCode: requestCode,
                };

                if (symbol) {
                    subscribeData.symbol = symbol;
                } else if (exchangeSegment && securityId) {
                    subscribeData.exchangeSegment = exchangeSegment;
                    subscribeData.securityId = securityId;
                } else {
                    return;
                }

                socket.emit('subscribe', subscribeData);
            }
        });

        socket.on('disconnect', () => {
            setConnectionStatus({ connected: false });
            setIsSubscribed(false);
            listenersSetupRef.current = false;
        });

        socket.on('connect_error', (error: any) => {
            const errorMessage =
                error?.message ||
                (typeof error === 'string' ? error : String(error)) ||
                'Connection error occurred';
            setConnectionStatus({
                connected: false,
                error: errorMessage,
            });
        });

        socket.on('connection-status', (status: ConnectionStatus) => {
            setConnectionStatus(status);
        });

        socket.on('subscribed', () => {
            setIsSubscribed(true);
        });

        socket.on('unsubscribed', () => {
            setIsSubscribed(false);
        });

        // Optimize data handlers - only update state if data actually changed
        const updateMarketData = (payload: MarketData) => {
            setMarketData((prev) => {
                // Only update if data actually changed
                if (
                    prev?.data?.lastTradedPrice === payload.data?.lastTradedPrice &&
                    prev?.data?.lastTradeTime === payload.data?.lastTradeTime
                ) {
                    return prev;
                }
                return {
                    instrument: { ...payload.instrument },
                    data: { ...payload.data },
                };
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
                ['ticker-data', 'quote-data', 'full-data', 'market-data'].includes(
                    eventName,
                )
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
            let errorMessage = 'Connection error occurred';

            if (error) {
                if (typeof error === 'string') {
                    errorMessage = error;
                } else if (error?.message) {
                    errorMessage = error.message;
                } else if (error?.error) {
                    errorMessage = error.error;
                } else if (typeof error === 'object' && Object.keys(error).length > 0) {
                    const errorStr = JSON.stringify(error);
                    if (errorStr !== '{}') {
                        errorMessage = errorStr;
                    }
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
        symbol,
        exchangeSegment,
        securityId,
        requestCode,
        autoSubscribe,
        getSocketUrl,
        isKilled,
        user?.id,
    ]);

    /**
     * Disconnect from WebSocket server
     */
    const disconnect = useCallback(() => {
        if (socketRef.current) {
            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
            socketRef.current = null;
            listenersSetupRef.current = false;
            setConnectionStatus({ connected: false });
            setIsSubscribed(false);
        }
    }, []);

    /**
     * Subscribe to instrument
     */
    const subscribe = useCallback(
        (subscribeOptions?: UseDhanMarketDataOptions) => {
            const socket = socketRef.current;

            if (!socket || !socket.connected) {
                return;
            }

            // Use provided options or fall back to hook-level variables
            const subscribeSymbol = subscribeOptions?.symbol || symbol;
            const subscribeExchangeSegment =
                subscribeOptions?.exchangeSegment || exchangeSegment;
            const subscribeSecurityId =
                subscribeOptions?.securityId || securityId;
            const subscribeRequestCode =
                subscribeOptions?.requestCode || requestCode;

            // Include user ID for authentication
            if (!user?.id) {
                console.warn('Cannot subscribe: User not authenticated');
                return;
            }

            const subscribeData: any = {
                userId: user.id, // Include user ID for authentication
                requestCode: subscribeRequestCode,
            };

            // Determine which instrument identifier to use
            if (subscribeSymbol) {
                subscribeData.symbol = subscribeSymbol;
            } else if (subscribeExchangeSegment && subscribeSecurityId) {
                subscribeData.exchangeSegment = subscribeExchangeSegment;
                subscribeData.securityId = subscribeSecurityId;
            } else {
                return;
            }

            socket.emit('subscribe', subscribeData);
        },
        [symbol, exchangeSegment, securityId, requestCode, user?.id],
    );

    /**
     * Unsubscribe from instrument
     */
    const unsubscribe = useCallback(() => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
            return;
        }

        const unsubscribeData: any = {};
        if (symbol) {
            unsubscribeData.symbol = symbol;
        } else if (exchangeSegment && securityId) {
            unsubscribeData.exchangeSegment = exchangeSegment;
            unsubscribeData.securityId = securityId;
        }

        socket.emit('unsubscribe', unsubscribeData);
    }, [symbol, exchangeSegment, securityId]);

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
     * Auto-connect on mount and when symbol/instrument changes
     * Reconnect when symbol changes to ensure we subscribe to the correct instrument
     */
    useEffect(() => {
        // If killswitch is active, disconnect and don't auto-connect
        if (isKilled) {
            disconnect();
            return;
        }

        if (autoConnect) {
            // If we have a symbol or instrument identifiers, connect/subscribe
            const hasInstrument = !!(symbol || (exchangeSegment && securityId));

            if (hasInstrument) {
                // If already connected, just resubscribe with new instrument
                if (socketRef.current?.connected) {
                    // Unsubscribe from old instrument first
                    if (isSubscribed) {
                        unsubscribe();
                    }
                    // Small delay to ensure unsubscribe completes
                    setTimeout(() => {
                        subscribe();
                    }, 100);
                } else {
                    // Not connected, connect first
                    connect();
                }
            }
        }

        return () => {
            // Only disconnect on unmount, not on every render
            if (socketRef.current) {
                disconnect();
            }
            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoConnect, symbol, exchangeSegment, securityId, isKilled]);

    return {
        marketData,
        connectionStatus,
        isConnected: connectionStatus.connected,
        isSubscribed,
        connect,
        disconnect,
        subscribe,
        unsubscribe,
        reconnect,
    };
}
