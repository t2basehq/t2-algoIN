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
        this.logger.log(`✅ Client connected: ${client.id}`);
        this.logger.log(`   Namespace: ${client.nsp.name}`);
        
        // Use namespace-specific sockets or fallback to server
        const sockets = this.server?.sockets?.sockets || client.nsp.sockets;
        const socketCount = sockets ? sockets.size : 0;
        this.logger.log(`   Total connected clients: ${socketCount}`);
        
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
        
        // Log all socket IDs for debugging (with null check)
        if (sockets) {
            const allSocketIds = Array.from(sockets.keys());
            this.logger.log(`   All socket IDs: ${allSocketIds.join(', ')}`);
        }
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

            // Ensure SecurityId is a number for consistent key matching
            const securityId =
                typeof instrument.SecurityId === 'string'
                    ? parseInt(instrument.SecurityId, 10)
                    : instrument.SecurityId;
            const instrumentKey = `${instrument.ExchangeSegment}:${securityId}`;
            this.logger.log(
                `🔑 Created subscription key: ${instrumentKey} (SecurityId: ${securityId}, type: ${typeof securityId})`,
            );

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
            this.logger.log(
                `📋 All subscribed instruments: ${Array.from(this.instrumentSubscribers.keys()).join(', ')}`,
            );
            
            // Log detailed subscription info for debugging
            this.instrumentSubscribers.forEach((clients, key) => {
                this.logger.log(
                    `   📌 ${key}: ${clients.size} client(s) - ${Array.from(clients).join(', ')}`,
                );
            });

            client.emit('subscribed', {
                instrument: {
                    exchangeSegment: instrument.ExchangeSegment,
                    securityId: instrument.SecurityId,
                },
                requestCode,
            });
            
            // Test: Send a test event to verify socket connection works
            this.logger.log(
                `🧪 Sending test event to client ${client.id} to verify connection...`,
            );
            client.emit('test-event', {
                message: 'Test event from backend',
                timestamp: Date.now(),
                instrumentKey,
            });
            this.logger.log(`✅ Test event sent to client ${client.id}`);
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
            if ('lastTradedPrice' in data) {
                this.logger.log(`💰 LTP from DhanHQ: ${data.lastTradedPrice}`);
            }

            // Create instrument key - ensure SecurityId is treated as number for matching
            const securityId =
                typeof data.securityId === 'string'
                    ? parseInt(data.securityId, 10)
                    : data.securityId;
            
            // Normalize exchange segment: UNKNOWN_0 is often used for IDX_I (Index segment)
            // DhanHQ sometimes sends byte 0 for indices, which maps to UNKNOWN_0
            let normalizedExchangeSegment = data.exchangeSegment;
            if (data.exchangeSegment === 'UNKNOWN_0') {
                normalizedExchangeSegment = 'IDX_I';
                this.logger.log(
                    `🔄 Normalizing exchange segment: UNKNOWN_0 → IDX_I`,
                );
            }
            
            const instrumentKey = `${normalizedExchangeSegment}:${securityId}`;
            this.logger.log(
                `🔑 Instrument key from DhanHQ: ${instrumentKey} (Original: ${data.exchangeSegment}:${securityId}, SecurityId: ${securityId}, type: ${typeof securityId})`,
            );

            // Get all clients subscribed to this instrument
            let subscribers = this.instrumentSubscribers.get(instrumentKey);
            this.logger.log(
                `👥 Subscribers for ${instrumentKey}: ${subscribers?.size || 0}`,
            );

            // If no subscribers found, try the original key as fallback
            if (!subscribers || subscribers.size === 0) {
                const originalKey = `${data.exchangeSegment}:${securityId}`;
                subscribers = this.instrumentSubscribers.get(originalKey);
                if (subscribers && subscribers.size > 0) {
                    this.logger.log(
                        `✅ Found subscribers using original key: ${originalKey}`,
                    );
                }
            }

            if (!subscribers || subscribers.size === 0) {
                this.logger.warn(
                    `⚠️ No subscribers found for instrument ${instrumentKey}. Data will be discarded.`,
                );
                this.logger.log(
                    `📋 Current subscriptions: ${Array.from(this.instrumentSubscribers.keys()).join(', ')}`,
                );
                this.logger.log(
                    `🔍 Looking for: ${instrumentKey} | Received: ExchangeSegment=${data.exchangeSegment}, SecurityId=${data.securityId}`,
                );
                return; // No subscribers
            }

            // Broadcast to all subscribed clients
            const eventName = this.getEventNameForResponseCode(
                data.responseCode,
            );
            
            // Use normalized exchange segment in payload for consistency
            const payload = {
                instrument: {
                    exchangeSegment: normalizedExchangeSegment, // Use normalized segment
                    securityId: data.securityId,
                },
                data: this.formatMarketData(data),
            };

            this.logger.log(
                `📤 Broadcasting ${eventName} to ${subscribers.size} client(s) for ${instrumentKey}`,
            );
            this.logger.log(
                `📡 Event name: ${eventName}, ResponseCode: ${data.responseCode}`,
            );

            // Safely access lastTradedPrice (may not exist for all packet types)
            const ltp =
                'lastTradedPrice' in payload.data
                    ? payload.data.lastTradedPrice
                    : 'N/A';
            this.logger.log(
                `📊 Data payload: LTP=${ltp}, Exchange=${payload.instrument.exchangeSegment} (normalized from ${data.exchangeSegment}), SecurityId=${payload.instrument.securityId}`,
            );
            this.logger.log(
                `📦 Full payload structure: ${JSON.stringify(payload, null, 2)}`,
            );

            let broadcastCount = 0;
            this.logger.log(
                `🔍 Attempting to broadcast to ${subscribers.size} subscriber(s)...`,
            );
            
            // Get sockets map from namespace - this.server is the namespace server
            // For namespaces, use this.server.sockets (which is a Map of Socket instances)
            const namespaceSockets = this.server?.sockets;
            const sockets = namespaceSockets instanceof Map ? namespaceSockets : null;
            
            // Log all available sockets for debugging
            if (sockets) {
                const allSocketIds = Array.from(sockets.keys());
                this.logger.log(
                    `📋 All connected sockets in namespace (${allSocketIds.length}): ${allSocketIds.join(', ')}`,
                );
            } else {
                this.logger.warn(
                    `⚠️ Could not access namespace sockets map`,
                );
            }
            this.logger.log(
                `📋 Subscriber socket IDs: ${Array.from(subscribers).join(', ')}`,
            );
            
            // Broadcast to all subscribed clients
            if (subscribers.size > 0) {
                subscribers.forEach((socketId) => {
                    this.logger.log(`  🔍 Looking up socket: ${socketId}`);
                    
                    // Try to get socket from namespace
                    const socket = sockets ? sockets.get(socketId) : null;
                    
                    if (socket && socket.connected) {
                        this.logger.log(
                            `  ✅ Socket found and connected! Emitting ${eventName} to client ${socketId}`,
                        );
                        const ltpForLog = 'lastTradedPrice' in payload.data 
                            ? payload.data.lastTradedPrice 
                            : 'N/A';
                        this.logger.log(
                            `     - LTP: ${ltpForLog}`,
                        );
                        this.logger.log(
                            `     - Instrument: ${payload.instrument.exchangeSegment}:${payload.instrument.securityId}`,
                        );
                        
                        try {
                            // Use server.to() which works correctly with namespaces
                            this.server.to(socketId).emit(eventName, payload);
                            broadcastCount++;
                            this.logger.log(
                                `  ✅ Successfully emitted ${eventName} to client ${socketId}`,
                            );
                        } catch (emitError: any) {
                            this.logger.error(
                                `  ❌ Error emitting to ${socketId}:`,
                                emitError,
                            );
                        }
                    } else {
                        // Socket not found or disconnected - clean up stale subscription
                        this.logger.warn(
                            `  ✗ Socket not found or disconnected: ${socketId}`,
                        );
                        subscribers.delete(socketId);
                        
                        // Try broadcasting anyway using server.to() (works even if socket not in map)
                        try {
                            this.server.to(socketId).emit(eventName, payload);
                            this.logger.log(
                                `  🔄 Tried fallback emission to ${socketId} using server.to()`,
                            );
                            broadcastCount++;
                        } catch (fallbackError: any) {
                            this.logger.error(
                                `  ❌ Fallback emission also failed:`,
                                fallbackError,
                            );
                        }
                    }
                });
            } else {
                // No subscribers found - broadcast to all clients in namespace as fallback
                this.logger.warn(
                    `⚠️ No subscribers found for ${instrumentKey}, broadcasting to all clients in namespace...`,
                );
                this.server.emit(eventName, payload);
                this.logger.log(
                    `📡 Broadcasted ${eventName} to all clients in namespace`,
                );
                broadcastCount = sockets ? sockets.size : 1; // Approximate count
            }

            this.logger.log(
                `✅ Successfully broadcasted ${eventName} to ${broadcastCount} client(s)`,
            );
            
            if (broadcastCount === 0) {
                this.logger.error(
                    `❌ WARNING: Data received but NO clients received it! Event: ${eventName}, Instrument: ${instrumentKey}`,
                );
                const sockets = this.server?.sockets?.sockets;
                const socketCount = sockets ? sockets.size : 0;
                this.logger.error(
                    `   Available sockets: ${socketCount}`,
                );
                this.logger.error(
                    `   Subscriber socket IDs: ${Array.from(subscribers).join(', ')}`,
                );
                
                // Last resort: Broadcast to all clients in namespace
                this.logger.warn(
                    `🆘 Last resort: Broadcasting ${eventName} to ALL clients in /market namespace`,
                );
                this.server.emit(eventName, payload);
                this.logger.log(
                    `📡 Broadcasted to all clients as last resort`,
                );
            }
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
