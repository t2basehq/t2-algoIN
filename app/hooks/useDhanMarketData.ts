'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useKillSwitch } from '../contexts/KillSwitchContext';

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
            console.log(
                '[WebSocket] 🔴 Killswitch is active, skipping connection',
            );
            return;
        }

        // If already connected and listeners are set up, don't reconnect
        if (socketRef.current?.connected && listenersSetupRef.current) {
            console.log(
                '[WebSocket] ⚠️ Already connected with listeners, skipping connection',
            );
            return; // Already connected with listeners
        }

        // If socket exists but not connected, clean it up first
        if (socketRef.current && !socketRef.current.connected) {
            console.log(
                '[WebSocket] 🧹 Cleaning up existing disconnected socket',
            );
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
        console.log(
            '[WebSocket] 🔌 Connecting to:',
            `${socketUrl}${namespace}`,
        );

        const socket = io(`${socketUrl}${namespace}`, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
            reconnectionAttempts: maxReconnectAttempts,
        });

        console.log('[WebSocket] 🔧 Setting up event listeners...');

        socket.on('connect', () => {
            console.log('[WebSocket] ✅ Connected to server');
            console.log('[WebSocket] 📍 Socket ID:', socket.id);
            console.log('[WebSocket] 🔌 Socket connected:', socket.connected);
            console.log(
                '[WebSocket] 📡 Socket transport:',
                socket.io?.engine?.transport?.name,
            );
            console.log(
                '[WebSocket] ✅ Event listeners are active and ready to receive data',
            );
            setConnectionStatus({ connected: true });
            reconnectAttemptsRef.current = 0;

            // Verify listeners are set up
            if (listenersSetupRef.current) {
                console.log('[WebSocket] ✅ Event listeners already set up');
            } else {
                console.log(
                    '[WebSocket] ⚠️ Event listeners not marked as set up, but they should be active',
                );
            }

            // Log connection details for debugging
            console.log('[WebSocket] 🧪 Connection details:', {
                socketId: socket.id,
                connected: socket.connected,
                disconnected: socket.disconnected,
            });

            // Auto-subscribe if enabled - subscribe directly here
            if (autoSubscribe) {
                const subscribeData: any = {
                    requestCode: requestCode,
                };

                if (symbol) {
                    subscribeData.symbol = symbol;
                    console.log(
                        '[WebSocket] 🔍 Will subscribe using symbol:',
                        symbol,
                    );
                } else if (exchangeSegment && securityId) {
                    subscribeData.exchangeSegment = exchangeSegment;
                    subscribeData.securityId = securityId;
                    console.log('[WebSocket] 🔍 Will subscribe using:', {
                        exchangeSegment,
                        securityId,
                    });
                } else {
                    console.warn(
                        '[WebSocket] ⚠️ Cannot subscribe: missing symbol or exchangeSegment+securityId',
                    );
                    return;
                }

                console.log(
                    '[WebSocket] 📤 Emitting subscribe event:',
                    subscribeData,
                );
                socket.emit('subscribe', subscribeData);
            } else {
                console.log(
                    '[WebSocket] ℹ️ Auto-subscribe disabled, waiting for manual subscribe',
                );
            }
        });

        socket.on('disconnect', (reason: string) => {
            console.log('[WebSocket] ❌ Disconnected:', reason);
            console.log(
                '[WebSocket] ⚠️ Socket disconnected - event listeners may be lost',
            );
            setConnectionStatus({ connected: false });
            setIsSubscribed(false);
            listenersSetupRef.current = false; // Mark listeners as not set up
        });

        socket.on('connect_error', (error: any) => {
            console.error(
                '[WebSocket] ❌ Connection error:',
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

        socket.on('connection-status', (status: ConnectionStatus) => {
            setConnectionStatus(status);
        });

        socket.on('subscribed', (data?: any) => {
            console.log(
                '[WebSocket] ✅ Subscription confirmed:',
                data || 'no data',
            );
            console.log('[WebSocket] 📊 Subscription details:', {
                instrument: data?.instrument,
                requestCode: data?.requestCode,
            });
            console.log(
                '[WebSocket] 🎯 Now listening for market data events:',
                {
                    tickerData: 'ticker-data',
                    quoteData: 'quote-data',
                    fullData: 'full-data',
                    subscribedInstrument: data?.instrument,
                },
            );
            setIsSubscribed(true);
        });

        socket.on('unsubscribed', () => {
            console.log('[WebSocket] 🔌 Unsubscribed');
            setIsSubscribed(false);
        });

        // Listen for test events from backend
        socket.on('test-event', (data: any) => {
            console.log(
                '[WebSocket] 🧪 TEST EVENT received from backend:',
                data,
            );
            console.log(
                '[WebSocket] ✅ Socket connection verified - backend can send events!',
            );
        });

        socket.on('quote-data', (payload: MarketData) => {
            console.log('[WebSocket] 📈 QUOTE DATA received:', {
                instrument: payload.instrument,
                ltp: payload.data?.lastTradedPrice,
                time: payload.data?.lastTradeTime,
                fullData: payload.data,
            });
            console.log(
                '[WebSocket] 📈 QUOTE DATA - LTP:',
                payload.data?.lastTradedPrice,
            );

            // Create a new object reference to ensure React detects the change
            const newMarketData: MarketData = {
                instrument: { ...payload.instrument },
                data: { ...payload.data },
            };
            setMarketData(newMarketData);
            console.log(
                '[WebSocket] ✅ Quote data state updated with LTP:',
                newMarketData.data?.lastTradedPrice,
            );
        });

        socket.on('ticker-data', (payload: MarketData) => {
            console.log('[WebSocket] 🎉 TICKER DATA EVENT RECEIVED!');
            console.log('[WebSocket] 📊 TICKER DATA received:', {
                instrument: payload.instrument,
                ltp: payload.data?.lastTradedPrice,
                time: payload.data?.lastTradeTime,
                fullData: payload.data,
                payloadType: typeof payload,
                hasData: !!payload.data,
            });
            console.log(
                '[WebSocket] 📊 TICKER DATA - LTP:',
                payload.data?.lastTradedPrice,
            );
            console.log(
                '[WebSocket] 📦 Full payload:',
                JSON.stringify(payload, null, 2),
            );

            // Create a new object reference to ensure React detects the change
            const newMarketData: MarketData = {
                instrument: { ...payload.instrument },
                data: { ...payload.data },
            };
            console.log(
                '[WebSocket] 🔄 Setting market data with new reference',
            );
            setMarketData(newMarketData);
            console.log(
                '[WebSocket] ✅ Market data state updated with LTP:',
                newMarketData.data?.lastTradedPrice,
            );
        });

        socket.on('full-data', (payload: MarketData) => {
            console.log('[WebSocket] 📊 FULL DATA received:', {
                instrument: payload.instrument,
                ltp: payload.data?.lastTradedPrice,
                time: payload.data?.lastTradeTime,
                fullData: payload.data,
            });
            console.log(
                '[WebSocket] 📊 FULL DATA - LTP:',
                payload.data?.lastTradedPrice,
            );

            // Create a new object reference to ensure React detects the change
            const newMarketData: MarketData = {
                instrument: { ...payload.instrument },
                data: { ...payload.data },
            };
            setMarketData(newMarketData);
            console.log(
                '[WebSocket] ✅ Full data state updated with LTP:',
                newMarketData.data?.lastTradedPrice,
            );
        });

        // Listen for any other events for debugging
        socket.onAny((eventName: string, ...args: any[]) => {
            if (
                !['connect', 'disconnect', 'connect_error', 'error'].includes(
                    eventName,
                )
            ) {
                console.log(`[WebSocket] 🔔 Event received: ${eventName}`, {
                    eventName,
                    argsCount: args.length,
                    firstArg: args[0],
                    allArgs: args,
                });

                // Specifically log market data events
                if (
                    [
                        'ticker-data',
                        'quote-data',
                        'full-data',
                        'market-data',
                    ].includes(eventName)
                ) {
                    console.log(
                        `[WebSocket] 🎯 MARKET DATA EVENT DETECTED: ${eventName}`,
                    );
                    console.log(
                        `[WebSocket] 🎯 MARKET DATA EVENT: ${eventName}`,
                        {
                            payload: args[0],
                            hasData: !!args[0],
                            hasLastTradedPrice:
                                !!args[0]?.data?.lastTradedPrice,
                            ltp: args[0]?.data?.lastTradedPrice,
                        },
                    );

                    // If this is a market data event, also update state
                    if (
                        args[0] &&
                        typeof args[0] === 'object' &&
                        'data' in args[0]
                    ) {
                        console.log(
                            `[WebSocket] 🔄 Updating market data from onAny handler for ${eventName}`,
                        );
                        const payload = args[0] as MarketData;
                        // Create a new object reference to ensure React detects the change
                        const newMarketData: MarketData = {
                            instrument: { ...payload.instrument },
                            data: { ...payload.data },
                        };
                        setMarketData(newMarketData);
                        console.log(
                            '[WebSocket] ✅ Market data updated from onAny with LTP:',
                            newMarketData.data?.lastTradedPrice,
                        );
                    }
                }
            }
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
                console.error('[WebSocket] Error:', errorMessage);
            }

            setConnectionStatus({
                connected: socket.connected,
                error: errorMessage,
            });
        });

        socketRef.current = socket;
        listenersSetupRef.current = true;
        console.log(
            '[WebSocket] ✅ Event listeners set up and socket stored in ref',
        );
    }, [
        symbol,
        exchangeSegment,
        securityId,
        requestCode,
        autoSubscribe,
        getSocketUrl,
        isKilled,
    ]);

    /**
     * Disconnect from WebSocket server
     */
    const disconnect = useCallback(() => {
        if (socketRef.current) {
            console.log('[WebSocket] 🔌 Disconnecting socket');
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
                return;
            }

            console.log('[WebSocket] 📤 Subscribing:', subscribeData);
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

        console.log('[WebSocket] 🔌 Unsubscribing');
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
            console.log(
                '[WebSocket] 🔴 Killswitch is active, disconnecting...',
            );
            disconnect();
            return;
        }

        if (autoConnect) {
            // If we have a symbol or instrument identifiers, connect/subscribe
            const hasInstrument = !!(symbol || (exchangeSegment && securityId));

            if (hasInstrument) {
                // If already connected, just resubscribe with new instrument
                if (socketRef.current?.connected) {
                    console.log(
                        '[WebSocket] 🔄 Instrument changed, resubscribing...',
                    );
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
                    console.log('[WebSocket] 🚀 Auto-connect triggered');
                    connect();
                }
            } else {
                console.log(
                    '[WebSocket] ⏳ Waiting for instrument to be available...',
                );
            }
        }

        return () => {
            // Only disconnect on unmount, not on every render
            if (socketRef.current) {
                console.log('[WebSocket] 🧹 Cleaning up socket connection');
                disconnect();
            }
            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoConnect, symbol, exchangeSegment, securityId, isKilled]); // Re-run when instrument changes or killswitch state changes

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
