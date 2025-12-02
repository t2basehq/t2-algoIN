'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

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

    const [marketData, setMarketData] = useState<MarketData | null>(null);
    const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>({
        connected: false,
    });
    const [isSubscribed, setIsSubscribed] = useState(false);

    const socketRef = useRef<Socket | null>(null);
    const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const reconnectAttemptsRef = useRef(0);
    const maxReconnectAttempts = 5;

    /**
     * Get WebSocket URL
     */
    const getSocketUrl = useCallback(() => {
        // In production, use the backend URL
        // In development, backend runs on port 3000
        if (typeof window !== 'undefined') {
            const protocol =
                window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const host = window.location.hostname;
            const port = process.env.NODE_ENV === 'production' ? '' : ':3000';
            return `${protocol}//${host}${port}`;
        }
        return 'ws://localhost:3000';
    }, []);

    /**
     * Connect to WebSocket server
     */
    const connect = useCallback(() => {
        if (socketRef.current?.connected) {
            return; // Already connected
        }

        const url = getSocketUrl();
        console.log('[useDhanMarketData] Connecting to:', url);

        const socket = io(`${url}/market`, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
            reconnectionAttempts: maxReconnectAttempts,
        });

        socket.on('connect', () => {
            console.log('[useDhanMarketData] Connected to WebSocket server');
            setConnectionStatus({ connected: true });
            reconnectAttemptsRef.current = 0;

            // Auto-subscribe if enabled - subscribe directly here
            if (autoSubscribe) {
                const subscribeData: any = {
                    requestCode: requestCode,
                };

                if (symbol) {
                    subscribeData.symbol = symbol;
                } else if (exchangeSegment && securityId) {
                    subscribeData.exchangeSegment = exchangeSegment;
                    subscribeData.securityId = securityId;
                } else {
                    console.warn(
                        '[useDhanMarketData] Auto-subscribe enabled but no instrument specified',
                    );
                    return;
                }

                console.log(
                    '[useDhanMarketData] Auto-subscribing to:',
                    subscribeData,
                );
                socket.emit('subscribe', subscribeData);
            }
        });

        socket.on('disconnect', (reason) => {
            console.log('[useDhanMarketData] Disconnected:', reason);
            setConnectionStatus({ connected: false });
            setIsSubscribed(false);
        });

        socket.on('connect_error', (error) => {
            console.error('[useDhanMarketData] Connection error:', error);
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
            console.log('[useDhanMarketData] Connection status:', status);
            setConnectionStatus(status);
        });

        socket.on('subscribed', () => {
            console.log('[useDhanMarketData] Subscribed to instrument');
            setIsSubscribed(true);
        });

        socket.on('unsubscribed', () => {
            console.log('[useDhanMarketData] Unsubscribed from instrument');
            setIsSubscribed(false);
        });

        socket.on('quote-data', (data: MarketData) => {
            console.log('[useDhanMarketData] Quote data received:', data);
            setMarketData(data);
        });

        socket.on('ticker-data', (data: MarketData) => {
            console.log('[useDhanMarketData] Ticker data received:', data);
            setMarketData(data);
        });

        socket.on('full-data', (data: MarketData) => {
            console.log('[useDhanMarketData] Full data received:', data);
            setMarketData(data);
        });

        socket.on('error', (error: any) => {
            // Handle different error formats
            let errorMessage = 'Connection error occurred';
            let shouldLog = true;

            if (error) {
                if (typeof error === 'string') {
                    errorMessage = error;
                } else if (error?.message) {
                    errorMessage = error.message;
                } else if (error?.error) {
                    errorMessage = error.error;
                } else if (typeof error === 'object') {
                    // Check if object is empty
                    const keys = Object.keys(error);
                    if (keys.length === 0) {
                        // Empty object {} - don't log, just use default message
                        shouldLog = false;
                        errorMessage = 'Connection error occurred';
                    } else {
                        // Object has properties, try to extract meaningful info
                        const errorStr = JSON.stringify(error);
                        if (errorStr !== '{}') {
                            errorMessage = errorStr;
                        } else {
                            shouldLog = false;
                        }
                    }
                }
            } else {
                shouldLog = false;
            }

            // Only log if we have meaningful error information
            if (shouldLog && errorMessage !== 'Connection error occurred') {
                console.error('[useDhanMarketData] Error:', errorMessage);
            }

            setConnectionStatus({
                connected: socket.connected,
                error: errorMessage,
            });
        });

        socketRef.current = socket;
    }, [
        symbol,
        exchangeSegment,
        securityId,
        requestCode,
        autoSubscribe,
        getSocketUrl,
    ]);

    /**
     * Disconnect from WebSocket server
     */
    const disconnect = useCallback(() => {
        if (socketRef.current) {
            console.log('[useDhanMarketData] Disconnecting...');
            socketRef.current.disconnect();
            socketRef.current = null;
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
                console.warn(
                    '[useDhanMarketData] Cannot subscribe: not connected',
                );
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

            const subscribeData: any = {
                requestCode: subscribeRequestCode,
            };

            // Determine which instrument identifier to use
            if (subscribeSymbol) {
                subscribeData.symbol = subscribeSymbol;
            } else if (subscribeExchangeSegment && subscribeSecurityId) {
                subscribeData.exchangeSegment = subscribeExchangeSegment;
                subscribeData.securityId = subscribeSecurityId;
            } else {
                console.error(
                    '[useDhanMarketData] Cannot subscribe: no instrument specified. ' +
                        `Symbol: ${subscribeSymbol}, ExchangeSegment: ${subscribeExchangeSegment}, SecurityId: ${subscribeSecurityId}`,
                );
                return;
            }

            console.log('[useDhanMarketData] Subscribing to:', subscribeData);
            socket.emit('subscribe', subscribeData);
        },
        [symbol, exchangeSegment, securityId, requestCode],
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

        console.log('[useDhanMarketData] Unsubscribing from:', unsubscribeData);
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
     * Auto-connect on mount
     */
    useEffect(() => {
        if (autoConnect) {
            connect();
        }

        return () => {
            disconnect();
            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
            }
        };
    }, [autoConnect, connect, disconnect]);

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
