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

    /**
     * Format timestamp to IST (Kolkata) timezone
     */
    private formatISTTime(timestamp: number | Date): string {
        const date = timestamp instanceof Date ? timestamp : new Date(timestamp * 1000);
        return date.toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        });
    }

    /**
     * Format current time to IST (Kolkata) timezone
     */
    private getCurrentISTTime(): string {
        return this.formatISTTime(new Date());
    }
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
                this.logger.log('\n✅ WebSocket connected successfully!');
                this.logger.log('⏳ Waiting for market data...\n');
                this.isConnected = true;
                this.isConnecting = false;
                this.resetReconnectAttempts(); // Reset on successful connection
                this.notifyConnectionStatus('connected');
                this.startPingPong();

                // Note: Based on working example, we don't need to send Connect Feed request
                // The connection is ready for subscriptions immediately
                this.logger.log(
                    '📊 Ready to receive market data. Waiting for subscription requests...',
                );
            });

            this.ws.on('message', (data: WebSocket.Data) => {
                if (!Buffer.isBuffer(data)) {
                    this.logger.warn(
                        '⚠️  Received non-binary message:',
                        typeof data,
                    );
                    this.logger.warn('Raw data:', data);
                    return;
                }

                const buffer = data as Buffer;

                // Log every message received (for debugging) - matching working example
                this.logger.log(
                    `\n📨 Message received: ${buffer.length} bytes`,
                );

                // Show first few bytes for debugging
                if (buffer.length > 0) {
                    const preview = Array.from(
                        buffer.slice(0, Math.min(20, buffer.length)),
                    )
                        .map((b) => `0x${b.toString(16).padStart(2, '0')}`)
                        .join(' ');
                    this.logger.log(
                        `   First bytes: ${preview}${buffer.length > 20 ? '...' : ''}`,
                    );
                    
                    // Also log as hex string for easier debugging (for small messages)
                    if (buffer.length <= 50) {
                        this.logger.log(`   Full hex: ${buffer.toString('hex')}`);
                    }
                }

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

                this.logger.error('\n❌ WebSocket error:', errorMessage);
                this.logger.error('Error details:', error);
                this.notifyConnectionStatus('error', error);
                // Don't reconnect on error - let the close handler handle it
            });

            this.ws.on('close', (code: number, reason: Buffer) => {
                const reasonStr = reason.toString() || 'No reason provided';
                this.logger.log(
                    `\n🔌 WebSocket closed: Code ${code}, Reason: ${reasonStr}`,
                );

                this.isConnected = false;
                this.isConnecting = false;
                this.stopPingPong();
                this.notifyConnectionStatus('disconnected');

                // Handle code 1006 (Abnormal Closure) - usually auth failure
                if (code === 1006) {
                    this.logger.error(
                        '❌ Abnormal closure - This usually indicates authentication failure.',
                    );
                    this.logger.error(
                        '   Please check your ACCESS_TOKEN and CLIENT_ID are correct.',
                    );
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

            // Handle ping from server (keep connection alive)
            this.ws.on('ping', () => {
                this.logger.log('🏓 Ping received from server');
                // WebSocket library automatically sends pong
            });

            this.ws.on('pong', () => {
                this.logger.log('🏓 Pong sent to server');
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

            // Convert SecurityId to string (as per working example - DhanHQ expects string)
            const instrumentListForRequest = batch.map((inst) => ({
                ExchangeSegment: inst.ExchangeSegment,
                SecurityId: String(inst.SecurityId), // Convert to string as per working example
            }));

            const subscribeRequest = {
                RequestCode: requestCode,
                InstrumentCount: batch.length,
                InstrumentList: instrumentListForRequest,
            };

            // Track subscribed instruments
            batch.forEach((inst) => {
                const key = `${inst.ExchangeSegment}:${inst.SecurityId}`;
                this.subscribedInstruments.add(key);
                this.logger.log(
                    `  ✓ Subscribing to: ${inst.ExchangeSegment}:${inst.SecurityId}`,
                );
            });

            this.logger.log(
                `\n📤 Sending subscription request:`,
                JSON.stringify(subscribeRequest, null, 2),
            );

            this.send(JSON.stringify(subscribeRequest));
            this.logger.log('✅ Subscription request sent!');
            this.logger.log(
                `✅ Subscription request sent for ${batch.length} instruments (batch ${Math.floor(i / batchSize) + 1})`,
            );
            this.logger.log(
                `⏰ Waiting for market data... (Market must be open: NSE 9:15 AM - 3:30 PM IST)`,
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
            this.logger.warn('⚠️  Message too short or not a buffer');
            return;
        }

        const buffer = data as Buffer;

        if (buffer.length < 8) {
            this.logger.warn(`⚠️  Message too short: ${buffer.length} bytes`);
            this.logger.log('   Buffer content:', buffer.toString('hex'));
            return;
        }

        const responseCode = buffer.readUInt8(0);

        this.logger.log(
            `📦 Processing message - Response Code: ${responseCode}, Size: ${buffer.length} bytes`,
        );

        try {
            switch (responseCode) {
                case FeedResponseCode.TICKER: // 2
                    this.logger.log('   → Parsing as TICKER packet');
                    this.parseTickerPacket(buffer);
                    break;
                case FeedResponseCode.QUOTE: // 4
                    this.logger.log('   → Parsing as QUOTE packet');
                    this.parseQuotePacket(buffer);
                    break;
                case FeedResponseCode.OI_DATA: // 5
                    this.logger.log('   → Parsing as OI DATA packet');
                    this.parseOIDataPacket(buffer);
                    break;
                case FeedResponseCode.PREV_CLOSE: // 6
                    this.logger.log('   → Parsing as PREVIOUS CLOSE packet');
                    this.parsePrevClosePacket(buffer);
                    break;
                case FeedResponseCode.FULL: // 8
                    this.logger.log(
                        '   → FULL PACKET received (parsing basic info)',
                    );
                    this.parseFullPacket(buffer);
                    break;
                case FeedResponseCode.DISCONNECT: // 50
                    this.logger.log('   → Parsing as DISCONNECT packet');
                    this.parseDisconnectPacket(buffer);
                    break;
                default:
                    this.logger.warn(
                        `⚠️  Unknown response code: ${responseCode}`,
                    );
                    this.logger.log(
                        '   Raw buffer (hex):',
                        buffer.toString('hex'),
                    );
                    this.logger.log(
                        '   Raw buffer (first 20 bytes):',
                        Array.from(buffer.slice(0, 20))
                            .map((b) => `0x${b.toString(16).padStart(2, '0')}`)
                            .join(' '),
                    );
            }
            
            // Log that we processed a market data packet
            if ([FeedResponseCode.TICKER, FeedResponseCode.QUOTE, FeedResponseCode.FULL].includes(responseCode)) {
                this.logger.log(`✅ Market data packet processed (ResponseCode: ${responseCode})`);
            }
        } catch (error: any) {
            this.logger.error('❌ Error parsing message:', error.message);
            this.logger.error('   Response Code:', responseCode);
            this.logger.error('   Buffer length:', buffer.length);
            this.logger.error('   Buffer (hex):', buffer.toString('hex'));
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

        this.logger.log(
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
     * Header is 8 bytes (0-7), so data starts at offset 8
     */
    private parseTickerPacket(buffer: Buffer): void {
        const header = this.parseResponseHeader(buffer, 0);
        // According to working example: LTP at bytes 8-11, LTT at bytes 12-15
        const lastTradedPrice = buffer.readFloatLE(8); // Bytes 8-11 (float32, Little Endian)
        const lastTradeTime = buffer.readUInt32LE(12); // Bytes 12-15 (int32, Little Endian)

        const tickerData: TickerPacketDto = {
            responseCode: FeedResponseCode.TICKER,
            exchangeSegment: header.exchangeSegment,
            securityId: header.securityId,
            lastTradedPrice: parseFloat(lastTradedPrice.toFixed(2)), // Round to 2 decimals
            lastTradeTime,
        };

        // Pretty print matching working example format
        this.logger.log('\n' + '='.repeat(60));
        this.logger.log('📊 TICKER DATA RECEIVED');
        this.logger.log('='.repeat(60));
        this.logger.log(`Security ID: ${tickerData.securityId}`);
        this.logger.log(`Exchange: ${tickerData.exchangeSegment}`);
        this.logger.log(`Last Traded Price: ₹${tickerData.lastTradedPrice}`);
        this.logger.log(
            `Last Trade Time: ${this.formatISTTime(lastTradeTime)} (IST)`,
        );
        this.logger.log(`Received at: ${this.getCurrentISTTime()} (IST)`);
        this.logger.log('='.repeat(60));
        
        // Compact readable summary
        this.logger.log(
            `💹 [${tickerData.exchangeSegment}:${tickerData.securityId}] LTP: ₹${tickerData.lastTradedPrice} | Time: ${this.formatISTTime(lastTradeTime)}`,
        );
        this.logger.log('='.repeat(60) + '\n');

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
            lastTradedPrice: parseFloat(lastTradedPrice.toFixed(2)),
            lastTradedQuantity,
            lastTradeTime,
            averageTradePrice: parseFloat(averageTradePrice.toFixed(2)),
            volume,
            totalSellQuantity,
            totalBuyQuantity,
            dayOpen: parseFloat(dayOpen.toFixed(2)),
            dayClose: parseFloat(dayClose.toFixed(2)),
            dayHigh: parseFloat(dayHigh.toFixed(2)),
            dayLow: parseFloat(dayLow.toFixed(2)),
        };

        // Pretty print matching working example format
        this.logger.log('\n' + '='.repeat(60));
        this.logger.log('📈 QUOTE DATA RECEIVED');
        this.logger.log('='.repeat(60));
        this.logger.log(
            `Security ID: ${quoteData.securityId} | Exchange: ${quoteData.exchangeSegment}`,
        );
        this.logger.log(
            `Last Traded Price: ₹${quoteData.lastTradedPrice} | Qty: ${quoteData.lastTradedQuantity}`,
        );
        this.logger.log(
            `Average Price: ₹${quoteData.averageTradePrice} | Volume: ${quoteData.volume.toLocaleString()}`,
        );
        this.logger.log(
            `Buy Qty: ${quoteData.totalBuyQuantity.toLocaleString()} | Sell Qty: ${quoteData.totalSellQuantity.toLocaleString()}`,
        );
        this.logger.log(
            `Day: Open ₹${quoteData.dayOpen} | High ₹${quoteData.dayHigh} | Low ₹${quoteData.dayLow} | Close ₹${quoteData.dayClose}`,
        );
        this.logger.log(
            `Last Trade Time: ${this.formatISTTime(quoteData.lastTradeTime)} (IST)`,
        );
        this.logger.log(`Received at: ${this.getCurrentISTTime()} (IST)`);
        this.logger.log('='.repeat(60));
        
        // Compact readable summary
        this.logger.log(
            `💹 [${quoteData.exchangeSegment}:${quoteData.securityId}] LTP: ₹${quoteData.lastTradedPrice} | Vol: ${quoteData.volume.toLocaleString()} | High: ₹${quoteData.dayHigh} | Low: ₹${quoteData.dayLow} | Change: ${((quoteData.lastTradedPrice - quoteData.dayClose) / quoteData.dayClose * 100).toFixed(2)}%`,
        );
        this.logger.log('='.repeat(60) + '\n');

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

        // Pretty print matching working example format
        this.logger.log('\n' + '='.repeat(60));
        this.logger.log('📊 FULL PACKET DATA');
        this.logger.log('='.repeat(60));
        this.logger.log(
            `Security ID: ${fullData.securityId} | Exchange: ${fullData.exchangeSegment}`,
        );
        this.logger.log(
            `Last Traded Price: ₹${fullData.lastTradedPrice.toFixed(2)} | Qty: ${fullData.lastTradedQuantity}`,
        );
        this.logger.log(
            `Volume: ${fullData.volume.toLocaleString()} | OI: ${fullData.openInterest.toLocaleString()}`,
        );
        this.logger.log(
            `Day: Open ₹${fullData.dayOpen.toFixed(2)} | High ₹${fullData.dayHigh.toFixed(2)} | Low ₹${fullData.dayLow.toFixed(2)} | Close ₹${fullData.dayClose.toFixed(2)}`,
        );
        this.logger.log(
            `Market Depth Levels: ${marketDepth.length} (showing basic info only)`,
        );
        this.logger.log(`Received at: ${this.getCurrentISTTime()} (IST)`);
        this.logger.log('='.repeat(60));
        
        // Compact readable summary
        const changePercent = fullData.dayClose > 0 
            ? ((fullData.lastTradedPrice - fullData.dayClose) / fullData.dayClose * 100).toFixed(2)
            : '0.00';
        this.logger.log(
            `💹 [${fullData.exchangeSegment}:${fullData.securityId}] LTP: ₹${fullData.lastTradedPrice.toFixed(2)} | Vol: ${fullData.volume.toLocaleString()} | OI: ${fullData.openInterest.toLocaleString()} | High: ₹${fullData.dayHigh.toFixed(2)} | Low: ₹${fullData.dayLow.toFixed(2)} | Change: ${changePercent}%`,
        );
        this.logger.log('='.repeat(60) + '\n');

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
            prevClose: parseFloat(prevClose.toFixed(2)),
            prevOI,
        };

        // Pretty print matching working example format
        this.logger.log('\n' + '='.repeat(60));
        this.logger.log('📅 PREVIOUS CLOSE DATA');
        this.logger.log('='.repeat(60));
        this.logger.log(
            `Security ID: ${prevCloseData.securityId} | Exchange: ${prevCloseData.exchangeSegment}`,
        );
        this.logger.log(`Previous Close: ₹${prevCloseData.prevClose}`);
        this.logger.log(
            `Previous Open Interest: ${prevCloseData.prevOI.toLocaleString()}`,
        );
        this.logger.log(`Received at: ${this.getCurrentISTTime()} (IST)`);
        this.logger.log('='.repeat(60));
        
        // Compact readable summary
        this.logger.log(
            `📅 [${prevCloseData.exchangeSegment}:${prevCloseData.securityId}] Prev Close: ₹${prevCloseData.prevClose} | Prev OI: ${prevCloseData.prevOI.toLocaleString()}`,
        );
        this.logger.log('='.repeat(60) + '\n');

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

        // Pretty print matching working example format
        this.logger.log('\n' + '='.repeat(60));
        this.logger.log('📊 OPEN INTEREST DATA');
        this.logger.log('='.repeat(60));
        this.logger.log(
            `Security ID: ${oiData.securityId} | Exchange: ${oiData.exchangeSegment}`,
        );
        this.logger.log(
            `Open Interest: ${oiData.openInterest.toLocaleString()}`,
        );
        this.logger.log(`Received at: ${this.getCurrentISTTime()} (IST)`);
        this.logger.log('='.repeat(60));
        
        // Compact readable summary
        this.logger.log(
            `📊 [${oiData.exchangeSegment}:${oiData.securityId}] Open Interest: ${oiData.openInterest.toLocaleString()}`,
        );
        this.logger.log('='.repeat(60) + '\n');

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

        // Pretty print matching working example format
        this.logger.log('🔌 DISCONNECT PACKET:');
        this.logger.log(JSON.stringify(disconnectData, null, 2));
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
        this.logger.log(
            `🔄 Broadcasting market data to ${this.marketDataCallbacks.size} callback(s)`,
        );
        this.logger.log(
            `📊 Data: ResponseCode=${data.responseCode}, ExchangeSegment=${data.exchangeSegment}, SecurityId=${data.securityId}`,
        );
        if ('lastTradedPrice' in data) {
            this.logger.log(`💰 LTP: ${data.lastTradedPrice}`);
        }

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
