/**
 * Market WebSocket Gateway
 * Bridges frontend clients with DhanHQ WebSocket Service
 */

import {
    WebSocketGateway,
    WebSocketServer,
    SubscribeMessage,
    OnGatewayConnection,
    OnGatewayDisconnect,
    MessageBody,
    ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, Optional, Inject, forwardRef, OnModuleInit } from '@nestjs/common';
import { DhanHQWebSocketService } from '../services/dhanhq-websocket.service.js';
import {
    FeedRequestCode,
    TickerPacketDto,
    QuotePacketDto,
    FullPacketDto,
    PrevClosePacketDto,
    OIDataPacketDto,
    InstrumentDto,
} from '../common/dto/dhanhq.dto.js';
import { getInstrument } from '../common/constants/instruments.constants.js';

/**
 * Client subscription data
 */
interface ClientSubscription {
    socketId: string;
    instruments: Set<string>; // Set of "ExchangeSegment:SecurityId" keys
}

@WebSocketGateway({
    cors: {
        origin: [
            'http://localhost:3000',
            'http://localhost:3001',
            process.env.FRONTEND_URL || 'http://localhost:3001',
        ],
        credentials: true,
    },
    namespace: '/market',
})
export class MarketGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
    @WebSocketServer()
    server!: Server;

    private readonly logger = new Logger(MarketGateway.name);
    private clientSubscriptions = new Map<string, ClientSubscription>();
    private instrumentSubscribers = new Map<string, Set<string>>(); // "ExchangeSegment:SecurityId" -> Set of socket IDs
    private clientUserIds = new Map<string, string>(); // socketId -> userId

    // OrdersPollingService will be injected via setter to avoid circular dependency
    private ordersPollingService: any;

    constructor(
        @Inject(forwardRef(() => DhanHQWebSocketService))
        private readonly dhanWebSocketService: DhanHQWebSocketService
    ) {}

    onModuleInit() {
        // Subscribe to DhanHQ market data events
        this.setupDhanDataListener();
        this.setupDhanConnectionListener();
    }

    /**
     * Set orders polling service (called from OrdersModule after initialization)
     */
    setOrdersPollingService(service: any) {
        this.ordersPollingService = service;
    }

    /**
     * Handle client connection
     */
    handleConnection(client: Socket) {
        this.clientSubscriptions.set(client.id, {
            socketId: client.id,
            instruments: new Set(),
        });

        const totalClients = this.clientSubscriptions.size;
        // Log removed

        // Send current connection status
        const status = this.dhanWebSocketService.getConnectionStatus();
        client.emit('connection-status', {
            connected: status.connected,
            subscribedCount: status.subscribedCount,
        });

        // Log all active subscriptions
        this.logAllSubscriptions();
    }

    /**
     * Handle client disconnection
     */
    handleDisconnect(client: Socket) {
        const subscription = this.clientSubscriptions.get(client.id);
        if (subscription) {
            const instruments = Array.from(subscription.instruments);
            // Unsubscribe from all instruments
            subscription.instruments.forEach((instrumentKey) => {
                this.unsubscribeFromInstrument(instrumentKey, client.id);
            });
            this.clientSubscriptions.delete(client.id);

            // Stop order polling for this user if they disconnect
            const userId = this.clientUserIds.get(client.id);
            if (userId && this.ordersPollingService) {
                this.ordersPollingService.stopPollingForUser(userId);
            }
            this.clientUserIds.delete(client.id);

            const totalClients = this.clientSubscriptions.size;
            // Logs removed

            // Log all active subscriptions after disconnect
            this.logAllSubscriptions();
        }
    }

    /**
     * Subscribe to market data for an instrument
     */
    @SubscribeMessage('subscribe')
    async handleSubscribe(
        @MessageBody()
        data: {
            userId?: string; // User ID for authentication
            symbol?: string;
            exchangeSegment?: string;
            securityId?: number;
            requestCode?: number; // 15=Ticker, 17=Quote, 21=Full, 23=Market Depth (default: 15=Ticker)
        },
        @ConnectedSocket() client: Socket,
    ) {
        try {
            let instrument: InstrumentDto | null = null;

            // Try to get instrument by symbol first
            if (data.symbol) {
                instrument = getInstrument(data.symbol);
            }

            // Fallback to direct specification
            if (!instrument && data.exchangeSegment && data.securityId) {
                instrument = {
                    ExchangeSegment: data.exchangeSegment,
                    SecurityId: data.securityId,
                };
            }

            if (!instrument) {
                client.emit('error', {
                    message:
                        'Invalid instrument. Provide either symbol or exchangeSegment+securityId',
                });
                return;
            }

            // Validate SecurityId
            if (instrument.SecurityId === 0 || !instrument.SecurityId) {
                client.emit('error', {
                    message: `SecurityId not configured for instrument. Please update app/config/instrument.config.ts with the correct SecurityId for ${data.symbol || 'this instrument'}`,
                });
                return;
            }

            // Ensure SecurityId is a number for consistent key matching
            const securityId =
                typeof instrument.SecurityId === 'string'
                    ? parseInt(instrument.SecurityId, 10)
                    : instrument.SecurityId;
            const instrumentKey = `${instrument.ExchangeSegment}:${securityId}`;

            const requestCode =
                data.requestCode || FeedRequestCode.SUBSCRIBE_TICKER; // Default to Ticker (15)

            // Ensure userId is provided
            if (!data.userId) {
                client.emit('error', {
                    message:
                        'User ID is required. Please provide userId in the subscribe message.',
                });
                return;
            }

            // Ensure DhanHQ connection is established
            const status = this.dhanWebSocketService.getConnectionStatus();
            if (!status.connected) {
                try {
                    await this.dhanWebSocketService.connect(data.userId);

                    // Wait for connection to be fully established
                    let attempts = 0;
                    const maxAttempts = 30; // 3 seconds max wait
                    while (attempts < maxAttempts) {
                        const currentStatus =
                            this.dhanWebSocketService.getConnectionStatus();
                        if (currentStatus.connected) {
                            break;
                        }
                        await new Promise((resolve) =>
                            setTimeout(resolve, 100),
                        );
                        attempts++;
                    }

                    const finalStatus =
                        this.dhanWebSocketService.getConnectionStatus();
                    if (!finalStatus.connected) {
                        throw new Error(
                            'Failed to establish DhanHQ WebSocket connection. Connection timeout after 3 seconds.',
                        );
                    }
                } catch (connectError: any) {
                    client.emit('error', {
                        message: `Failed to connect to DhanHQ: ${connectError.message || 'Unknown error'}`,
                    });
                    return;
                }
            }

            // Subscribe to instrument in DhanHQ
            try {
                this.dhanWebSocketService.subscribe([instrument], requestCode);
            } catch (subscribeError: any) {
                client.emit('error', {
                    message: `Subscription failed: ${subscribeError.message}`,
                });
                return;
            }

            // Track subscription
            const subscription = this.clientSubscriptions.get(client.id);
            if (subscription) {
                subscription.instruments.add(instrumentKey);
            }

            // Track instrument subscribers
            if (!this.instrumentSubscribers.has(instrumentKey)) {
                this.instrumentSubscribers.set(instrumentKey, new Set());
            }
            this.instrumentSubscribers.get(instrumentKey)!.add(client.id);

            const totalSubscribers =
                this.instrumentSubscribers.get(instrumentKey)?.size || 0;
            // Log removed

            // Log all active subscriptions after new subscription
            this.logAllSubscriptions();

            client.emit('subscribed', {
                instrument: {
                    exchangeSegment: instrument.ExchangeSegment,
                    securityId: instrument.SecurityId,
                },
                requestCode,
            });
        } catch (error: any) {
            client.emit('error', {
                message: error.message || 'Failed to subscribe',
            });
        }
    }

    /**
     * Unsubscribe from market data
     */
    @SubscribeMessage('unsubscribe')
    handleUnsubscribe(
        @MessageBody()
        data: {
            symbol?: string;
            exchangeSegment?: string;
            securityId?: number;
        },
        @ConnectedSocket() client: Socket,
    ) {
        try {
            let instrument: InstrumentDto | null = null;

            if (data.symbol) {
                instrument = getInstrument(data.symbol);
            }

            if (!instrument && data.exchangeSegment && data.securityId) {
                instrument = {
                    ExchangeSegment: data.exchangeSegment,
                    SecurityId: data.securityId,
                };
            }

            if (!instrument) {
                client.emit('error', {
                    message: 'Invalid instrument',
                });
                return;
            }

            const instrumentKey = `${instrument.ExchangeSegment}:${instrument.SecurityId}`;
            this.unsubscribeFromInstrument(instrumentKey, client.id);

            const remainingSubscribers =
                this.instrumentSubscribers.get(instrumentKey)?.size || 0;
            // Log removed

            // Log all active subscriptions after unsubscribe
            this.logAllSubscriptions();

            client.emit('unsubscribed', {
                instrument: {
                    exchangeSegment: instrument.ExchangeSegment,
                    securityId: instrument.SecurityId,
                },
            });
        } catch (error: any) {
            client.emit('error', {
                message: error.message || 'Failed to unsubscribe',
            });
        }
    }

    /**
     * Get connection status
     */
    @SubscribeMessage('get-status')
    handleGetStatus(@ConnectedSocket() client: Socket) {
        const status = this.dhanWebSocketService.getConnectionStatus();
        client.emit('connection-status', {
            connected: status.connected,
            subscribedCount: status.subscribedCount,
        });
    }

    /**
     * Start order polling for a user
     */
    @SubscribeMessage('start-order-polling')
    handleStartOrderPolling(
        @MessageBody() data: { userId: string },
        @ConnectedSocket() client: Socket,
    ) {
        try {
            if (!data.userId) {
                client.emit('error', {
                    message: 'User ID is required to start order polling',
                });
                return;
            }

            // Store userId for this client
            this.clientUserIds.set(client.id, data.userId);

            // Start polling for this user
            if (this.ordersPollingService) {
                this.ordersPollingService.startPollingForUser(data.userId);
                client.emit('order-polling-started', {
                    userId: data.userId,
                    message: 'Order polling started successfully',
                });
            } else {
                client.emit('error', {
                    message: 'Order polling service not available',
                });
            }
        } catch (error: any) {
            client.emit('error', {
                message: `Failed to start order polling: ${error.message}`,
            });
        }
    }

    /**
     * Stop order polling for a user
     */
    @SubscribeMessage('stop-order-polling')
    handleStopOrderPolling(
        @MessageBody() data: { userId?: string },
        @ConnectedSocket() client: Socket,
    ) {
        try {
            const userId = data.userId || this.clientUserIds.get(client.id);

            if (!userId) {
                client.emit('error', {
                    message: 'User ID is required to stop order polling',
                });
                return;
            }

            // Stop polling for this user
            if (this.ordersPollingService) {
                this.ordersPollingService.stopPollingForUser(userId);
                this.clientUserIds.delete(client.id);
                client.emit('order-polling-stopped', {
                    userId: userId,
                    message: 'Order polling stopped successfully',
                });
            } else {
                client.emit('error', {
                    message: 'Order polling service not available',
                });
            }
        } catch (error: any) {
            client.emit('error', {
                message: `Failed to stop order polling: ${error.message}`,
            });
        }
    }

    /**
     * Setup listener for DhanHQ market data
     */
    private setupDhanDataListener() {
        this.dhanWebSocketService.onMarketData((data) => {
            // Create instrument key - ensure SecurityId is treated as number for matching
            const securityId =
                typeof data.securityId === 'string'
                    ? parseInt(data.securityId, 10)
                    : data.securityId;

            // Normalize exchange segment: UNKNOWN_0 is often used for IDX_I (Index segment)
            let normalizedExchangeSegment = data.exchangeSegment;
            if (data.exchangeSegment === 'UNKNOWN_0') {
                normalizedExchangeSegment = 'IDX_I';
            }

            const instrumentKey = `${normalizedExchangeSegment}:${securityId}`;

            // Get all clients subscribed to this instrument
            let subscribers = this.instrumentSubscribers.get(instrumentKey);

            // If no subscribers found, try the original key as fallback
            if (!subscribers || subscribers.size === 0) {
                const originalKey = `${data.exchangeSegment}:${securityId}`;
                subscribers = this.instrumentSubscribers.get(originalKey);
            }

            if (!subscribers || subscribers.size === 0) {
                return; // No subscribers
            }

            // Broadcast to all subscribed clients
            const eventName = this.getEventNameForResponseCode(
                data.responseCode,
            );

            const payload = {
                instrument: {
                    exchangeSegment: normalizedExchangeSegment,
                    securityId: data.securityId,
                },
                data: this.formatMarketData(data),
            };

            // Logs removed

            // Get sockets map from namespace
            const namespaceSockets = this.server?.sockets;
            const sockets =
                namespaceSockets instanceof Map ? namespaceSockets : null;

            // Broadcast to all subscribed clients
            if (subscribers.size > 0) {
                subscribers.forEach((socketId) => {
                    const socket = sockets ? sockets.get(socketId) : null;

                    if (socket && socket.connected) {
                        try {
                            this.server.to(socketId).emit(eventName, payload);
                        } catch (emitError: any) {
                            // Silent error handling
                        }
                    } else {
                        subscribers.delete(socketId);
                        try {
                            this.server.to(socketId).emit(eventName, payload);
                        } catch (fallbackError: any) {
                            // Silent error handling
                        }
                    }
                });
            } else {
                // Fallback: broadcast to all clients in namespace
                this.server.emit(eventName, payload);
            }
        });
    }

    /**
     * Setup listener for DhanHQ connection status
     */
    private setupDhanConnectionListener() {
        this.dhanWebSocketService.onConnectionStatus((status, error) => {
            // Broadcast connection status to all clients
            this.server.emit('connection-status', {
                connected: status === 'connected',
                error: error?.message,
            });
        });
    }

    /**
     * Unsubscribe client from instrument
     */
    private unsubscribeFromInstrument(instrumentKey: string, socketId: string) {
        const subscribers = this.instrumentSubscribers.get(instrumentKey);
        if (subscribers) {
            subscribers.delete(socketId);
            if (subscribers.size === 0) {
                this.instrumentSubscribers.delete(instrumentKey);
            }
        }

        const subscription = this.clientSubscriptions.get(socketId);
        if (subscription) {
            subscription.instruments.delete(instrumentKey);
        }
    }

    /**
     * Log all active subscriptions and connections
     */
    private logAllSubscriptions() {
        const totalClients = this.clientSubscriptions.size;
        const totalInstruments = this.instrumentSubscribers.size;

        // Logs removed

        if (this.instrumentSubscribers.size > 0) {
            const subscriptionsList: string[] = [];
            this.instrumentSubscribers.forEach((subscribers, instrumentKey) => {
                subscriptionsList.push(
                    `  • ${instrumentKey} (${subscribers.size} subscriber${subscribers.size !== 1 ? 's' : ''})`,
                );
            });
            // Log removed
        }

        // Log DhanHQ connection status
        const dhanStatus = this.dhanWebSocketService.getConnectionStatus();
        // Log removed
    }

    /**
     * Get event name based on response code
     */
    private getEventNameForResponseCode(responseCode: number): string {
        switch (responseCode) {
            case 2: // Ticker
                return 'ticker-data';
            case 4: // Quote
                return 'quote-data';
            case 8: // Full
                return 'full-data';
            case 5: // OI Data
                return 'oi-data';
            case 6: // Prev Close
                return 'prev-close-data';
            default:
                return 'market-data';
        }
    }

    /**
     * Format market data for frontend
     */
    private formatMarketData(
        data:
            | TickerPacketDto
            | QuotePacketDto
            | FullPacketDto
            | PrevClosePacketDto
            | OIDataPacketDto,
    ) {
        // Handle PrevClosePacketDto
        if ('prevClose' in data) {
            return {
                prevClose: data.prevClose,
                prevOI: data.prevOI,
            };
        }

        // Handle OIDataPacketDto
        if ('openInterest' in data && !('lastTradedPrice' in data)) {
            return {
                openInterest: data.openInterest,
            };
        }

        // Handle Ticker, Quote, and Full packets
        const base = {
            lastTradedPrice: (data as any).lastTradedPrice || 0,
            lastTradeTime: (data as any).lastTradeTime || 0,
        };

        // Add Quote/Full specific fields
        if ('lastTradedQuantity' in data) {
            return {
                ...base,
                lastTradedQuantity: data.lastTradedQuantity,
                averageTradePrice: data.averageTradePrice,
                volume: data.volume,
                totalSellQuantity: data.totalSellQuantity,
                totalBuyQuantity: data.totalBuyQuantity,
                dayOpen: data.dayOpen,
                dayClose: data.dayClose,
                dayHigh: data.dayHigh,
                dayLow: data.dayLow,
                ...('openInterest' in data && {
                    openInterest: data.openInterest,
                }),
                ...('marketDepth' in data && { marketDepth: data.marketDepth }),
            };
        }

        return base;
    }
}
