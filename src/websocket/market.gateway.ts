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
import { Logger } from '@nestjs/common';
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
export class MarketGateway implements OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server!: Server;

    private readonly logger = new Logger(MarketGateway.name);
    private clientSubscriptions = new Map<string, ClientSubscription>();
    private instrumentSubscribers = new Map<string, Set<string>>(); // "ExchangeSegment:SecurityId" -> Set of socket IDs

    constructor(private readonly dhanWebSocketService: DhanHQWebSocketService) {
        this.logger.log('🌐 Market WebSocket Gateway initialized');
        this.logger.log(
            '📡 Ready to accept client connections on /market namespace',
        );
        // Subscribe to DhanHQ market data events
        this.setupDhanDataListener();
        this.setupDhanConnectionListener();
    }

    /**
     * Handle client connection
     */
    handleConnection(client: Socket) {
        this.logger.log(`Client connected: ${client.id}`);
        this.clientSubscriptions.set(client.id, {
            socketId: client.id,
            instruments: new Set(),
        });

        // Send current connection status
        const status = this.dhanWebSocketService.getConnectionStatus();
        client.emit('connection-status', {
            connected: status.connected,
            subscribedCount: status.subscribedCount,
        });
    }

    /**
     * Handle client disconnection
     */
    handleDisconnect(client: Socket) {
        this.logger.log(`Client disconnected: ${client.id}`);
        const subscription = this.clientSubscriptions.get(client.id);
        if (subscription) {
            // Unsubscribe from all instruments
            subscription.instruments.forEach((instrumentKey) => {
                this.unsubscribeFromInstrument(instrumentKey, client.id);
            });
            this.clientSubscriptions.delete(client.id);
        }
    }

    /**
     * Subscribe to market data for an instrument
     */
    @SubscribeMessage('subscribe')
    async handleSubscribe(
        @MessageBody()
        data: {
            symbol?: string;
            exchangeSegment?: string;
            securityId?: number;
            requestCode?: number; // 15=Ticker, 17=Quote, 21=Full, 23=Market Depth (default: 15=Ticker)
        },
        @ConnectedSocket() client: Socket,
    ) {
        this.logger.log(
            `📥 Subscription request received from client ${client.id}:`,
            JSON.stringify(data, null, 2),
        );
        try {
            let instrument: InstrumentDto | null = null;

            // Try to get instrument by symbol first
            if (data.symbol) {
                instrument = getInstrument(data.symbol);
                this.logger.log(
                    `🔍 Looking up instrument by symbol: ${data.symbol}`,
                );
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
                this.logger.error(
                    `❌ SecurityId is 0 or invalid for instrument: ${data.symbol || 'unknown'}`,
                );
                client.emit('error', {
                    message: `SecurityId not configured for instrument. Please update app/config/instrument.config.ts with the correct SecurityId for ${data.symbol || 'this instrument'}`,
                });
                return;
            }

            this.logger.log(
                `✅ Instrument validated: ${instrument.ExchangeSegment}:${instrument.SecurityId} (SecurityId type: ${typeof instrument.SecurityId})`,
            );

            const instrumentKey = `${instrument.ExchangeSegment}:${instrument.SecurityId}`;
            const requestCode =
                data.requestCode || FeedRequestCode.SUBSCRIBE_TICKER; // Default to Ticker (15)

            // Ensure DhanHQ connection is established
            const status = this.dhanWebSocketService.getConnectionStatus();
            if (!status.connected) {
                this.logger.log('Connecting to DhanHQ WebSocket...');
                try {
                    // Start connection (this is async but doesn't wait for 'open' event)
                    await this.dhanWebSocketService.connect();

                    // Wait for connection to be fully established
                    // The connect() method triggers the WebSocket connection, but the 'open' event
                    // is handled asynchronously. We need to wait for isConnected to be true.
                    let attempts = 0;
                    const maxAttempts = 30; // 3 seconds max wait (30 * 100ms)
                    while (attempts < maxAttempts) {
                        const currentStatus =
                            this.dhanWebSocketService.getConnectionStatus();
                        if (currentStatus.connected) {
                            this.logger.log(
                                'DhanHQ WebSocket connection established',
                            );
                            break;
                        }
                        // Wait 100ms before checking again
                        await new Promise((resolve) =>
                            setTimeout(resolve, 100),
                        );
                        attempts++;
                    }

                    // Final check if connection was established
                    const finalStatus =
                        this.dhanWebSocketService.getConnectionStatus();
                    if (!finalStatus.connected) {
                        throw new Error(
                            'Failed to establish DhanHQ WebSocket connection. Connection timeout after 3 seconds.',
                        );
                    }
                } catch (connectError: any) {
                    this.logger.error(
                        'Failed to connect to DhanHQ:',
                        connectError,
                    );
                    client.emit('error', {
                        message: `Failed to connect to DhanHQ: ${connectError.message || 'Unknown error'}`,
                    });
                    return;
                }
            }

            // Subscribe to instrument in DhanHQ
            this.logger.log(
                `📡 Subscribing to DhanHQ: ${instrument.ExchangeSegment}:${instrument.SecurityId} with RequestCode=${requestCode}`,
            );
            try {
                this.dhanWebSocketService.subscribe([instrument], requestCode);
                this.logger.log(
                    `✅ Subscription request sent to DhanHQ successfully`,
                );
            } catch (subscribeError: any) {
                this.logger.error(
                    `❌ Failed to subscribe to DhanHQ:`,
                    subscribeError,
                );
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

            this.logger.log(
                `✅ Client ${client.id} subscribed to ${instrumentKey}`,
            );
            this.logger.log(
                `📊 Total subscriptions: ${this.instrumentSubscribers.size} instrument(s), ${Array.from(this.instrumentSubscribers.values()).reduce((sum, set) => sum + set.size, 0)} client(s)`,
            );
            this.logger.debug(
                `📋 All subscribed instruments: ${Array.from(this.instrumentSubscribers.keys()).join(', ')}`,
            );

            client.emit('subscribed', {
                instrument: {
                    exchangeSegment: instrument.ExchangeSegment,
                    securityId: instrument.SecurityId,
                },
                requestCode,
            });
        } catch (error: any) {
            this.logger.error('Subscribe error:', error);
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

            client.emit('unsubscribed', {
                instrument: {
                    exchangeSegment: instrument.ExchangeSegment,
                    securityId: instrument.SecurityId,
                },
            });
        } catch (error: any) {
            this.logger.error('Unsubscribe error:', error);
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
     * Setup listener for DhanHQ market data
     */
    private setupDhanDataListener() {
        this.logger.log('🔗 Setting up DhanHQ market data listener...');
        this.dhanWebSocketService.onMarketData((data) => {
            this.logger.log(
                `📨 Market data received from DhanHQ: ResponseCode=${data.responseCode}, ExchangeSegment=${data.exchangeSegment}, SecurityId=${data.securityId}`,
            );

            // Create instrument key
            const instrumentKey = `${data.exchangeSegment}:${data.securityId}`;
            this.logger.debug(`🔑 Instrument key: ${instrumentKey}`);

            // Get all clients subscribed to this instrument
            const subscribers = this.instrumentSubscribers.get(instrumentKey);
            this.logger.debug(
                `👥 Subscribers for ${instrumentKey}: ${subscribers?.size || 0}`,
            );

            if (!subscribers || subscribers.size === 0) {
                this.logger.warn(
                    `⚠️ No subscribers found for instrument ${instrumentKey}. Data will be discarded.`,
                );
                this.logger.debug(
                    `📋 Current subscriptions: ${Array.from(this.instrumentSubscribers.keys()).join(', ')}`,
                );
                return; // No subscribers
            }

            // Broadcast to all subscribed clients
            const eventName = this.getEventNameForResponseCode(
                data.responseCode,
            );
            const payload = {
                instrument: {
                    exchangeSegment: data.exchangeSegment,
                    securityId: data.securityId,
                },
                data: this.formatMarketData(data),
            };

            this.logger.log(
                `📤 Broadcasting ${eventName} to ${subscribers.size} client(s) for ${instrumentKey}`,
            );

            let broadcastCount = 0;
            subscribers.forEach((socketId) => {
                const socket = this.server.sockets.sockets.get(socketId);
                if (socket) {
                    socket.emit(eventName, payload);
                    broadcastCount++;
                    this.logger.debug(`  ✓ Sent to client ${socketId}`);
                } else {
                    // Clean up stale subscription
                    this.logger.warn(
                        `  ✗ Stale subscription removed: ${socketId}`,
                    );
                    subscribers.delete(socketId);
                }
            });

            this.logger.log(
                `✅ Successfully broadcasted to ${broadcastCount} client(s)`,
            );
        });
        this.logger.log('✅ DhanHQ market data listener registered');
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

        this.logger.log(
            `Client ${socketId} unsubscribed from ${instrumentKey}`,
        );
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
