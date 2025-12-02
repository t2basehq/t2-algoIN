/**
 * DhanHQ WebSocket Service - Live Market Feed
 * Handles WebSocket connection, binary message parsing, and data streaming
 * Reference: https://dhanhq.co/docs/v2/live-market-feed/
 */

import {
    Injectable,
    Logger,
    OnModuleInit,
    OnModuleDestroy,
} from '@nestjs/common';
import WebSocket from 'ws';
import { config } from '../config/config.js';
import {
    SubscribeRequestDto,
    DisconnectRequestDto,
    FeedRequestCode,
    FeedResponseCode,
    TickerPacketDto,
    QuotePacketDto,
    FullPacketDto,
    PrevClosePacketDto,
    OIDataPacketDto,
    DisconnectPacketDto,
    MarketDepthLevelDto,
    InstrumentDto,
} from '../common/dto/dhanhq.dto.js';

/**
 * Market data callback type
 */
export type MarketDataCallback = (
    data:
        | TickerPacketDto
        | QuotePacketDto
        | FullPacketDto
        | PrevClosePacketDto
        | OIDataPacketDto,
) => void;

/**
 * Connection status callback type
 */
export type ConnectionStatusCallback = (
    status: 'connected' | 'disconnected' | 'error',
    error?: Error,
) => void;

@Injectable()
export class DhanHQWebSocketService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(DhanHQWebSocketService.name);
    private ws: WebSocket | null = null;
    private reconnectTimer: NodeJS.Timeout | null = null;
    private pingTimer: NodeJS.Timeout | null = null;
    private isConnected = false;
    private isConnecting = false;
    private subscribedInstruments: Set<string> = new Set();
    private marketDataCallbacks: Set<MarketDataCallback> = new Set();
    private connectionStatusCallbacks: Set<ConnectionStatusCallback> =
        new Set();

    // Configuration - read directly from process.env as fallback
    private get wsConfig() {
        return {
            url: config.dhan.websocket.url,
            version: config.dhan.websocket.version,
            authType: config.dhan.websocket.authType,
            // Read directly from process.env as fallback (in case config loaded before dotenv)
            accessToken:
                config.dhan.websocket.accessToken ||
                config.dhan.accessToken ||
                process.env.DHANHQ_ACCESS_TOKEN ||
                '',
            clientId:
                config.dhan.websocket.clientId ||
                config.dhan.clientId ||
                process.env.DHANHQ_CLIENT_ID ||
                '',
        };
    }
    private readonly reconnectDelay = 10000; // 10 seconds (increased to avoid rate limiting)
    private readonly maxReconnectAttempts = 10;
    private reconnectAttempts = 0;
    private isRateLimited = false;
    private rateLimitResetTime: number | null = null;

    constructor() {
        if (!this.wsConfig.accessToken || !this.wsConfig.clientId) {
            this.logger.warn(
                'DhanHQ WebSocket credentials not configured. Set DHANHQ_ACCESS_TOKEN and DHANHQ_CLIENT_ID environment variables.',
            );
        }
    }

    async onModuleInit() {
        this.logger.log('🚀 DhanHQ WebSocket Service initialized');
        this.logger.log(
            `📋 Configuration: URL=${this.wsConfig.url}, Version=${this.wsConfig.version}, AuthType=${this.wsConfig.authType}`,
        );
        this.logger.log(
            `🔑 Credentials: TokenLength=${this.wsConfig.accessToken?.length || 0}, ClientID=${this.wsConfig.clientId ? 'Set' : 'Missing'}`,
        );
        this.logger.log(
            '💡 WebSocket will connect automatically when first subscription is requested',
        );
        // Auto-connect on module init (optional - can be removed if manual connection preferred)
        // await this.connect();
    }

    async onModuleDestroy() {
        await this.disconnect();
    }

    /**
     * Establish WebSocket connection to DhanHQ
     */
    async connect(): Promise<void> {
        if (this.isConnected || this.isConnecting) {
            this.logger.warn('WebSocket already connected or connecting');
            return;
        }

        // Check if we're rate limited
        if (this.isRateLimited) {
            const waitTime = this.rateLimitResetTime
                ? Math.ceil((this.rateLimitResetTime - Date.now()) / 1000)
                : 120;

            if (waitTime > 0) {
                throw new Error(
                    `Rate limited by DhanHQ. Please wait ${waitTime} seconds before trying again. ` +
                        `Too many connection attempts were made.`,
                );
            } else {
                // Rate limit period expired
                this.isRateLimited = false;
                this.rateLimitResetTime = null;
            }
        }

        // Check credentials with detailed error message
        if (!this.wsConfig.accessToken || !this.wsConfig.clientId) {
            const missing = [];
            if (!this.wsConfig.accessToken) missing.push('DHANHQ_ACCESS_TOKEN');
            if (!this.wsConfig.clientId) missing.push('DHANHQ_CLIENT_ID');

            this.logger.error(
                `Missing DhanHQ credentials: ${missing.join(', ')}. ` +
                    `Access Token present: ${!!this.wsConfig.accessToken}, ` +
                    `Client ID present: ${!!this.wsConfig.clientId}`,
            );

            throw new Error(
                `DhanHQ credentials not configured. Missing: ${missing.join(', ')}. ` +
                    `Please set these environment variables in your .env file.`,
            );
        }

        this.isConnecting = true;

        try {
            const wsUrl = `${this.wsConfig.url}?version=${this.wsConfig.version}&token=${this.wsConfig.accessToken}&clientId=${this.wsConfig.clientId}&authType=${this.wsConfig.authType}`;

            this.logger.log(
                `Connecting to DhanHQ WebSocket: ${this.wsConfig.url}`,
            );
            this.logger.debug(
                `Connection parameters: version=${this.wsConfig.version}, ` +
                    `clientId=${this.wsConfig.clientId}, ` +
                    `authType=${this.wsConfig.authType}, ` +
                    `tokenLength=${this.wsConfig.accessToken?.length || 0}`,
            );

            this.ws = new WebSocket(wsUrl);

            this.ws.on('open', () => {
                this.logger.log('✅ DhanHQ WebSocket connected successfully!');
                this.logger.log(
                    '🔗 Connection established to DhanHQ market feed',
                );
                this.isConnected = true;
                this.isConnecting = false;
                this.resetReconnectAttempts(); // Reset on successful connection
                this.notifyConnectionStatus('connected');
                this.startPingPong();

                // Send Connect Feed request (RequestCode: 11) as per DhanHQ documentation
                try {
                    const connectRequest = {
                        RequestCode: FeedRequestCode.CONNECT_FEED,
                    };
                    this.send(JSON.stringify(connectRequest));
                    this.logger.log(
                        '📡 Sent Connect Feed request (RequestCode: 11)',
                    );
                } catch (error) {
                    this.logger.error(
                        'Failed to send Connect Feed request:',
                        error,
                    );
                }

                // Note: You should subscribe to instruments after connection
                // The connection will stay alive as long as you have active subscriptions
                this.logger.log(
                    '📊 Ready to receive market data. Waiting for subscription requests...',
                );
            });

            this.ws.on('message', (data: WebSocket.Data) => {
                this.logger.log(
                    `📥 Raw message received from DhanHQ: Type=${Buffer.isBuffer(data) ? 'Buffer' : typeof data}, Size=${Buffer.isBuffer(data) ? (data as Buffer).length : 'N/A'}`,
                );
                this.handleMessage(data);
            });

            this.ws.on('error', (error: Error) => {
                const errorMessage = error.message || String(error);

                // Check for rate limiting (HTTP 429)
                if (
                    errorMessage.includes('429') ||
                    errorMessage.includes('Too Many Requests')
                ) {
                    this.isRateLimited = true;
                    // Rate limit typically resets after 60 seconds, but we'll wait longer to be safe
                    this.rateLimitResetTime = Date.now() + 120000; // 2 minutes

                    this.logger.error(
                        '⚠️  RATE LIMIT ERROR (429): Too many connection attempts. ' +
                            'DhanHQ is rate limiting your connection requests. ' +
                            'Please wait before trying again. ' +
                            'Will retry after 2 minutes.',
                    );

                    // Stop all reconnection attempts
                    this.clearReconnectTimer();
                    this.reconnectAttempts = 0; // Reset attempts

                    // Schedule a retry after rate limit period
                    setTimeout(() => {
                        this.isRateLimited = false;
                        this.rateLimitResetTime = null;
                        this.logger.log(
                            'Rate limit period expired. You can try connecting again.',
                        );
                    }, 120000); // 2 minutes

                    this.notifyConnectionStatus(
                        'error',
                        new Error(
                            'Rate limited by DhanHQ - too many connection attempts',
                        ),
                    );
                    return; // Don't proceed with normal error handling
                }

                this.logger.error('WebSocket error:', errorMessage);
                this.logger.error('Error details:', {
                    message: error.message,
                    stack: error.stack,
                });
                this.notifyConnectionStatus('error', error);
                // Don't reconnect on error - let the close handler handle it
            });

            this.ws.on('close', (code: number, reason: Buffer) => {
                const reasonStr = reason.toString() || 'No reason provided';
                this.logger.warn(
                    `WebSocket closed: Code ${code}, Reason: ${reasonStr}`,
                );

                this.isConnected = false;
                this.isConnecting = false;
                this.stopPingPong();
                this.notifyConnectionStatus('disconnected');

                // Handle code 1006 (Abnormal Closure) - usually auth failure
                if (code === 1006) {
                    // Increment attempts for 1006 errors BEFORE checking
                    this.reconnectAttempts++;

                    if (this.reconnectAttempts === 1) {
                        // First 1006 - log detailed info
                        this.logger.error(
                            `WebSocket closed with code 1006 (Abnormal Closure). ` +
                                `This usually indicates authentication failure or server rejection. ` +
                                `Please verify your credentials are correct. ` +
                                `Token length: ${this.wsConfig.accessToken?.length || 0}, ` +
                                `Client ID: ${this.wsConfig.clientId || 'missing'}`,
                        );
                    }

                    // Stop after 3 attempts with 1006 (likely auth issue)
                    if (this.reconnectAttempts >= 3) {
                        this.logger.error(
                            `❌ STOPPING reconnection attempts after ${this.reconnectAttempts} failures. ` +
                                `Connection keeps closing with code 1006 (likely authentication failure). ` +
                                `Please check your DhanHQ credentials and token validity.`,
                        );
                        this.clearReconnectTimer();
                        this.notifyConnectionStatus(
                            'error',
                            new Error(
                                'Authentication failed - connection rejected by server after 3 attempts',
                            ),
                        );
                        return; // Don't reconnect - STOP HERE
                    }

                    // Continue with reconnection for first 2 attempts
                    this.logger.warn(
                        `Attempt ${this.reconnectAttempts}/3: Will retry connection in ${this.reconnectDelay * this.reconnectAttempts}ms...`,
                    );
                    // Call handleReconnect but tell it not to increment again
                    this.handleReconnect(false); // false = don't increment, already done
                    return; // Return early for 1006 errors
                }

                // For other close codes, use normal reconnection logic
                this.handleReconnect(true); // true = increment in handleReconnect
            });

            this.ws.on('pong', () => {
                // Server ping received, pong sent automatically by ws library
                this.logger.debug('Pong received from server');
            });
        } catch (error) {
            this.logger.error('Failed to create WebSocket connection:', error);
            this.isConnecting = false;
            this.notifyConnectionStatus('error', error as Error);
            throw error;
        }
    }

    /**
     * Disconnect WebSocket connection
     */
    async disconnect(): Promise<void> {
        if (this.ws) {
            try {
                // Send disconnect request
                const disconnectRequest: DisconnectRequestDto = {
                    RequestCode: FeedRequestCode.DISCONNECT_FEED,
                };
                this.send(JSON.stringify(disconnectRequest));
            } catch (error) {
                this.logger.error('Error sending disconnect request:', error);
            }

            this.ws.close();
            this.ws = null;
        }

        this.isConnected = false;
        this.stopPingPong();
        this.clearReconnectTimer();
        this.logger.log('WebSocket disconnected');
    }

    /**
     * Subscribe to instruments
     * @param instruments Array of instruments to subscribe
     * @param requestCode Feed request code: 15=Ticker, 17=Quote, 21=Full, 23=Market Depth
     */
    subscribe(
        instruments: InstrumentDto[],
        requestCode: number = FeedRequestCode.SUBSCRIBE_TICKER,
    ): void {
        if (!this.isConnected || !this.ws) {
            throw new Error('WebSocket not connected. Call connect() first.');
        }

        this.logger.log(
            `🔔 Subscribing to ${instruments.length} instrument(s) with RequestCode: ${requestCode}`,
        );

        // Split into batches of 100 (DhanHQ limit)
        const batchSize = 100;
        for (let i = 0; i < instruments.length; i += batchSize) {
            const batch = instruments.slice(i, i + batchSize);

            const subscribeRequest: SubscribeRequestDto = {
                RequestCode: requestCode,
                InstrumentCount: batch.length,
                InstrumentList: batch,
            };

            // Track subscribed instruments
            batch.forEach((inst) => {
                const key = `${inst.ExchangeSegment}:${inst.SecurityId}`;
                this.subscribedInstruments.add(key);
                this.logger.log(
                    `  ✓ Subscribing to: ${inst.ExchangeSegment}:${inst.SecurityId}`,
                );
            });

            this.logger.debug(
                `📤 Sending subscription request:`,
                JSON.stringify(subscribeRequest, null, 2),
            );

            this.send(JSON.stringify(subscribeRequest));
            this.logger.log(
                `✅ Subscription request sent for ${batch.length} instruments (batch ${Math.floor(i / batchSize) + 1})`,
            );
        }

        // Log summary of all subscribed instruments
        this.logger.log(
            `📊 Total subscribed instruments: ${this.subscribedInstruments.size}`,
        );
        this.logger.log(
            `📋 Subscribed instruments: ${Array.from(this.subscribedInstruments).join(', ')}`,
        );
        this.logger.log(`⏰ Waiting for market data from DhanHQ...`);
        this.logger.warn(
            `⚠️  NOTE: Market data will only arrive if:` +
                `\n   1. Market is open (NSE: 9:15 AM - 3:30 PM IST)` +
                `\n   2. SecurityId is correct and instrument exists` +
                `\n   3. Instrument is actively trading` +
                `\n   4. DhanHQ is sending data for this instrument`,
        );
    }

    /**
     * Unsubscribe from instruments (send disconnect and reconnect)
     */
    async unsubscribe(): Promise<void> {
        this.subscribedInstruments.clear();
        await this.disconnect();
    }

    /**
     * Register callback for market data
     */
    onMarketData(callback: MarketDataCallback): () => void {
        this.marketDataCallbacks.add(callback);
        // Return unsubscribe function
        return () => {
            this.marketDataCallbacks.delete(callback);
        };
    }

    /**
     * Register callback for connection status
     */
    onConnectionStatus(callback: ConnectionStatusCallback): () => void {
        this.connectionStatusCallbacks.add(callback);
        // Return unsubscribe function
        return () => {
            this.connectionStatusCallbacks.delete(callback);
        };
    }

    /**
     * Get connection status
     */
    getConnectionStatus(): { connected: boolean; subscribedCount: number } {
        return {
            connected: this.isConnected,
            subscribedCount: this.subscribedInstruments.size,
        };
    }

    /**
     * Send message over WebSocket
     */
    private send(message: string): void {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            throw new Error('WebSocket not open');
        }
        this.ws.send(message);
    }

    /**
     * Handle incoming WebSocket messages (binary format)
     */
    private handleMessage(data: WebSocket.Data): void {
        if (!Buffer.isBuffer(data)) {
            this.logger.warn('⚠️ Received non-binary message from DhanHQ');
            return;
        }

        try {
            const buffer = data as Buffer;
            const responseCode = buffer.readUInt8(0); // First byte is response code

            this.logger.log(
                `📦 Received WebSocket data: ResponseCode=${responseCode}, BufferSize=${buffer.length} bytes`,
            );

            // Log first few bytes for debugging
            if (buffer.length > 0) {
                const firstBytes = Array.from(
                    buffer.slice(0, Math.min(16, buffer.length)),
                )
                    .map((b) => `0x${b.toString(16).padStart(2, '0')}`)
                    .join(' ');
                this.logger.debug(`🔍 First bytes: ${firstBytes}`);
            }

            switch (responseCode) {
                case FeedResponseCode.TICKER:
                    this.parseTickerPacket(buffer);
                    break;
                case FeedResponseCode.QUOTE:
                    this.parseQuotePacket(buffer);
                    break;
                case FeedResponseCode.FULL:
                    this.parseFullPacket(buffer);
                    break;
                case FeedResponseCode.PREV_CLOSE:
                    this.parsePrevClosePacket(buffer);
                    break;
                case FeedResponseCode.OI_DATA:
                    this.parseOIDataPacket(buffer);
                    break;
                case FeedResponseCode.DISCONNECT:
                    this.parseDisconnectPacket(buffer);
                    break;
                default:
                    this.logger.warn(
                        `⚠️ Unknown response code: ${responseCode}. Buffer size: ${buffer.length} bytes`,
                    );
                    // Log full buffer for debugging
                    if (buffer.length <= 100) {
                        const hexDump = Array.from(buffer)
                            .map((b) => `0x${b.toString(16).padStart(2, '0')}`)
                            .join(' ');
                        this.logger.debug(`Full buffer: ${hexDump}`);
                    }
            }
        } catch (error) {
            this.logger.error('Error parsing message:', error);
        }
    }

    /**
     * Parse Response Header (8 bytes)
     */
    private parseResponseHeader(
        buffer: Buffer,
        offset: number = 0,
    ): {
        responseCode: number;
        messageLength: number;
        exchangeSegment: string;
        securityId: number;
    } {
        const responseCode = buffer.readUInt8(offset);
        const messageLength = buffer.readUInt16LE(offset + 1); // Little Endian
        const exchangeSegmentByte = buffer.readUInt8(offset + 3);
        const securityId = buffer.readUInt32LE(offset + 4); // Little Endian

        // Map exchange segment byte to string (you may need to adjust based on DhanHQ docs)
        const exchangeSegmentMap: Record<number, string> = {
            1: 'NSE_EQ',
            2: 'NSE_FNO',
            3: 'BSE_EQ',
            4: 'BSE_FNO',
            5: 'MCX_FO',
            6: 'NCDEX_FO',
            7: 'MCX_COM', // MCX Commodities
            8: 'NCDEX_COM', // NCDEX Commodities
            9: 'NSE_IND', // NSE Indices
            10: 'BSE_IND', // BSE Indices
            11: 'IDX_I', // Index segment (NIFTY, BANKNIFTY, etc.)
        };
        const exchangeSegment =
            exchangeSegmentMap[exchangeSegmentByte] ||
            `UNKNOWN_${exchangeSegmentByte}`;

        this.logger.debug(
            `📋 Parsed header: ResponseCode=${responseCode}, ExchangeSegmentByte=${exchangeSegmentByte} (${exchangeSegment}), SecurityId=${securityId}, MessageLength=${messageLength}`,
        );

        return {
            responseCode,
            messageLength,
            exchangeSegment,
            securityId,
        };
    }

    /**
     * Parse Ticker Packet (Response Code: 2)
     */
    private parseTickerPacket(buffer: Buffer): void {
        const header = this.parseResponseHeader(buffer, 0);
        const lastTradedPrice = buffer.readFloatLE(9); // Little Endian float32
        const lastTradeTime = buffer.readUInt32LE(13); // Little Endian int32

        const tickerData: TickerPacketDto = {
            responseCode: FeedResponseCode.TICKER,
            exchangeSegment: header.exchangeSegment,
            securityId: header.securityId,
            lastTradedPrice,
            lastTradeTime,
        };

        this.logger.log(
            `📊 TICKER Data: ${header.exchangeSegment}:${header.securityId} | LTP: ${lastTradedPrice} | Time: ${new Date(lastTradeTime * 1000).toISOString()}`,
        );

        this.notifyMarketData(tickerData);
    }

    /**
     * Parse Quote Packet (Response Code: 4)
     */
    private parseQuotePacket(buffer: Buffer): void {
        const header = this.parseResponseHeader(buffer, 0);
        const lastTradedPrice = buffer.readFloatLE(9);
        const lastTradedQuantity = buffer.readUInt16LE(13);
        const lastTradeTime = buffer.readUInt32LE(15);
        const averageTradePrice = buffer.readFloatLE(19);
        const volume = buffer.readUInt32LE(23);
        const totalSellQuantity = buffer.readUInt32LE(27);
        const totalBuyQuantity = buffer.readUInt32LE(31);
        const dayOpen = buffer.readFloatLE(35);
        const dayClose = buffer.readFloatLE(39);
        const dayHigh = buffer.readFloatLE(43);
        const dayLow = buffer.readFloatLE(47);

        const quoteData: QuotePacketDto = {
            responseCode: FeedResponseCode.QUOTE,
            exchangeSegment: header.exchangeSegment,
            securityId: header.securityId,
            lastTradedPrice,
            lastTradedQuantity,
            lastTradeTime,
            averageTradePrice,
            volume,
            totalSellQuantity,
            totalBuyQuantity,
            dayOpen,
            dayClose,
            dayHigh,
            dayLow,
        };

        this.logger.log(
            `📈 QUOTE Data: ${header.exchangeSegment}:${header.securityId} | ` +
                `LTP: ${lastTradedPrice} | Qty: ${lastTradedQuantity} | ` +
                `Volume: ${volume} | High: ${dayHigh} | Low: ${dayLow} | ` +
                `Open: ${dayOpen} | Close: ${dayClose}`,
        );

        this.notifyMarketData(quoteData);
    }

    /**
     * Parse Full Packet with Market Depth (Response Code: 8)
     */
    private parseFullPacket(buffer: Buffer): void {
        const header = this.parseResponseHeader(buffer, 0);
        const lastTradedPrice = buffer.readFloatLE(9);
        const lastTradedQuantity = buffer.readUInt16LE(13);
        const lastTradeTime = buffer.readUInt32LE(15);
        const averageTradePrice = buffer.readFloatLE(19);
        const volume = buffer.readUInt32LE(23);
        const totalSellQuantity = buffer.readUInt32LE(27);
        const totalBuyQuantity = buffer.readUInt32LE(31);
        const openInterest = buffer.readUInt32LE(35);
        const highestOI = buffer.readUInt32LE(39);
        const lowestOI = buffer.readUInt32LE(43);
        const dayOpen = buffer.readFloatLE(47);
        const dayClose = buffer.readFloatLE(51);
        const dayHigh = buffer.readFloatLE(55);
        const dayLow = buffer.readFloatLE(59);

        // Parse Market Depth (5 levels, 20 bytes each = 100 bytes total)
        const marketDepth: MarketDepthLevelDto[] = [];
        for (let i = 0; i < 5; i++) {
            const offset = 63 + i * 20;
            const depthLevel: MarketDepthLevelDto = {
                bidQuantity: buffer.readUInt32LE(offset),
                askQuantity: buffer.readUInt32LE(offset + 4),
                bidOrders: buffer.readUInt16LE(offset + 8),
                askOrders: buffer.readUInt16LE(offset + 10),
                bidPrice: buffer.readFloatLE(offset + 13),
                askPrice: buffer.readFloatLE(offset + 17),
            };
            marketDepth.push(depthLevel);
        }

        const fullData: FullPacketDto = {
            responseCode: FeedResponseCode.FULL,
            exchangeSegment: header.exchangeSegment,
            securityId: header.securityId,
            lastTradedPrice,
            lastTradedQuantity,
            lastTradeTime,
            averageTradePrice,
            volume,
            totalSellQuantity,
            totalBuyQuantity,
            openInterest,
            highestOI,
            lowestOI,
            dayOpen,
            dayClose,
            dayHigh,
            dayLow,
            marketDepth,
        };

        this.logger.log(
            `📊 FULL Data: ${header.exchangeSegment}:${header.securityId} | ` +
                `LTP: ${lastTradedPrice} | Volume: ${volume} | OI: ${openInterest} | ` +
                `High: ${dayHigh} | Low: ${dayLow} | MarketDepth Levels: ${marketDepth.length}`,
        );

        this.notifyMarketData(fullData);
    }

    /**
     * Parse Previous Close Packet (Response Code: 6)
     */
    private parsePrevClosePacket(buffer: Buffer): void {
        const header = this.parseResponseHeader(buffer, 0);
        const prevClose = buffer.readFloatLE(9);
        const prevOI = buffer.readUInt32LE(13);

        const prevCloseData: PrevClosePacketDto = {
            responseCode: FeedResponseCode.PREV_CLOSE,
            exchangeSegment: header.exchangeSegment,
            securityId: header.securityId,
            prevClose,
            prevOI,
        };

        this.logger.log(
            `📅 PREV_CLOSE Data: ${header.exchangeSegment}:${header.securityId} | ` +
                `PrevClose: ${prevClose} | PrevOI: ${prevOI}`,
        );

        this.notifyMarketData(prevCloseData);
    }

    /**
     * Parse OI Data Packet (Response Code: 5)
     */
    private parseOIDataPacket(buffer: Buffer): void {
        const header = this.parseResponseHeader(buffer, 0);
        const openInterest = buffer.readUInt32LE(9);

        const oiData: OIDataPacketDto = {
            responseCode: FeedResponseCode.OI_DATA,
            exchangeSegment: header.exchangeSegment,
            securityId: header.securityId,
            openInterest,
        };

        this.logger.log(
            `📊 OI_DATA: ${header.exchangeSegment}:${header.securityId} | OpenInterest: ${openInterest}`,
        );

        this.notifyMarketData(oiData);
    }

    /**
     * Parse Disconnect Packet (Response Code: 50)
     */
    private parseDisconnectPacket(buffer: Buffer): void {
        const header = this.parseResponseHeader(buffer, 0);
        const disconnectCode = buffer.readUInt16LE(9);

        const disconnectData: DisconnectPacketDto = {
            responseCode: FeedResponseCode.DISCONNECT,
            disconnectCode,
        };

        this.logger.warn(`Disconnect packet received: Code ${disconnectCode}`);
        this.notifyMarketData(disconnectData as any);
    }

    /**
     * Notify all market data callbacks
     */
    private notifyMarketData(
        data:
            | TickerPacketDto
            | QuotePacketDto
            | FullPacketDto
            | PrevClosePacketDto
            | OIDataPacketDto,
    ): void {
        // Log the complete data object for debugging
        this.logger.debug(
            `🔄 Broadcasting market data to ${this.marketDataCallbacks.size} callback(s):`,
            JSON.stringify(data, null, 2),
        );

        this.marketDataCallbacks.forEach((callback) => {
            try {
                callback(data);
            } catch (error) {
                this.logger.error('Error in market data callback:', error);
            }
        });
    }

    /**
     * Notify all connection status callbacks
     */
    private notifyConnectionStatus(
        status: 'connected' | 'disconnected' | 'error',
        error?: Error,
    ): void {
        this.connectionStatusCallbacks.forEach((callback) => {
            try {
                callback(status, error);
            } catch (err) {
                this.logger.error('Error in connection status callback:', err);
            }
        });
    }

    /**
     * Start ping-pong mechanism (server sends ping every 10 seconds)
     */
    private startPingPong(): void {
        // WebSocket library handles pong automatically
        // Just log that we're ready to receive pings
        this.logger.debug('Ping-pong mechanism active');
    }

    /**
     * Stop ping-pong mechanism
     */
    private stopPingPong(): void {
        // Nothing to do - handled by WebSocket library
    }

    /**
     * Handle reconnection logic
     * @param shouldIncrement - Whether to increment reconnectAttempts (false if already incremented)
     */
    private handleReconnect(shouldIncrement: boolean = true): void {
        // Don't reconnect if we've hit max attempts
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            this.logger.error(
                `Max reconnection attempts (${this.maxReconnectAttempts}) reached. Stopping.`,
            );
            return;
        }

        this.clearReconnectTimer();

        // Increment only if requested (for 1006 errors, it's already incremented)
        if (shouldIncrement) {
            this.reconnectAttempts++;
        }

        // Use longer delays to avoid rate limiting
        // Start with 10 seconds, then 20, 30, etc. (instead of 5, 10, 15)
        const baseDelay = 10000; // 10 seconds minimum
        const delay = baseDelay * this.reconnectAttempts; // 10s, 20s, 30s...

        this.logger.log(
            `Attempting to reconnect in ${delay / 1000}s (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`,
        );

        this.reconnectTimer = setTimeout(() => {
            this.connect().catch((error) => {
                this.logger.error('Reconnection failed:', error);
            });
        }, delay);
    }

    /**
     * Reset reconnection attempts (call this on successful connection)
     */
    private resetReconnectAttempts(): void {
        this.reconnectAttempts = 0;
        this.clearReconnectTimer();
    }

    /**
     * Clear reconnect timer
     */
    private clearReconnectTimer(): void {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }
}
