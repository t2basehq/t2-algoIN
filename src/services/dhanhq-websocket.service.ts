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
import { SupabaseService } from './supabase.service.js';
import { NotificationService } from '../notifications/notification.service.js';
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

    // Store user-specific credentials
    private currentUserId: string | null = null;
    private currentAccessToken: string | null = null;
    private currentClientId: string | null = null;

    // WebSocket notification state
    private wsConnectedNotificationSent = false;
    private lastWsNotificationTime = 0;

    // Configuration - base WebSocket settings
    private get wsConfig() {
        return {
            url: config.dhan.websocket.url,
            version: config.dhan.websocket.version,
            authType: config.dhan.websocket.authType,
        };
    }
    private readonly reconnectDelay = 10000; // 10 seconds (increased to avoid rate limiting)
    private readonly maxReconnectAttempts = 10;
    private reconnectAttempts = 0;
    private isRateLimited = false;
    private rateLimitResetTime: number | null = null;

    // Health monitoring metrics
    private lastTickAt: Date | null = null;
    private reconnectTimestamps: Date[] = []; // Track reconnects in last hour
    private isReconnecting = false;

    // Connection Promise
    private connectionPromise: Promise<void> | null = null;

    // Throttling
    private lastEmitTimes = new Map<string, number>();
    private readonly THROTTLE_MS = 100; // Max 1 update per 100ms per instrument

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly notificationService: NotificationService,
    ) { }

    async onModuleInit() {
        // Service initialized - logs removed for cleaner output
        // Note: WebSocket connection is lazy - it connects when a client subscribes
        // This prevents unnecessary connections when no one is using the service
    }

    async onModuleDestroy() {
        await this.disconnect();
    }

    /**
     * Establish WebSocket connection to DhanHQ. 
     * Ensures only ONE connection exists. Concurrent callers will await the same connection promise.
     */
    async connect(userId: string): Promise<void> {
        if (!userId) {
            throw new Error('User ID is required to connect WebSocket. Please authenticate first.');
        }

        // If currently fully connected, immediately return successfully.
        // We do *not* disconnect and reconnect just because the userId changes, as this is a SINGLETON system-wide feed
        if (this.isConnected) {
            this.logger.debug(`[DhanHQ WS] Already connected. Reusing existing connection for request from user ${userId}`);
            return Promise.resolve();
        }

        // If a connection is already in progress, return the existing promise to queue up callers.
        if (this.connectionPromise) {
            this.logger.debug(`[DhanHQ WS] Connection already in progress. Queueing request from user ${userId}`);
            return this.connectionPromise;
        }

        // Check if we're rate limited
        if (this.isRateLimited) {
            const waitTime = this.rateLimitResetTime
                ? Math.ceil((this.rateLimitResetTime - Date.now()) / 1000)
                : 120;

            if (waitTime > 0) {
                throw new Error(`Rate limited by DhanHQ. Please wait ${waitTime} seconds before trying again. Too many connection attempts.`);
            } else {
                this.isRateLimited = false;
                this.rateLimitResetTime = null;
            }
        }

        // Create the singleton connection promise
        this.connectionPromise = new Promise(async (resolve, reject) => {
            try {
                this.isConnecting = true;

                // Get user's profile to retrieve credentials
                const profile = await this.supabaseService.getProfile(userId);

                if (!profile || !profile.dhan_access_token || !profile.dhan_client_id) {
                    const missing = [];
                    if (!profile?.dhan_access_token) missing.push('access token');
                    if (!profile?.dhan_client_id) missing.push('client ID');

                    throw new Error(
                        `DhanHQ credentials not found in profile for user ${userId}. Missing: ${missing.join(', ')}. ` +
                        `Please set your credentials in the profile settings.`
                    );
                }

                // Store credentials for this connection
                this.currentUserId = userId;
                this.currentAccessToken = profile.dhan_access_token;
                this.currentClientId = profile.dhan_client_id;

                const wsUrl = `${this.wsConfig.url}?version=${this.wsConfig.version}&token=${this.currentAccessToken}&clientId=${this.currentClientId}&authType=${this.wsConfig.authType}`;

                // Logs removed

                this.ws = new WebSocket(wsUrl);

                this.ws.on('open', () => {
                    // Logs removed
                    this.isConnected = true;
                    this.isConnecting = false;
                    this.isReconnecting = false;
                    this.resetReconnectAttempts();
                    // Record reconnect timestamp
                    this.reconnectTimestamps.push(new Date());
                    // Clean up old reconnects (older than 1 hour)
                    const oneHourAgo = Date.now() - 60 * 60 * 1000;
                    this.reconnectTimestamps = this.reconnectTimestamps.filter(
                        (ts) => ts.getTime() > oneHourAgo,
                    );
                    this.notifyConnectionStatus('connected');
                    this.startPingPong();

                    // Send Telegram and UI notification when WebSocket connects
                    // The notification service has a flag to prevent spam, so it will only send once per connection session
                    if (this.currentUserId) {
                        const nowMs = Date.now();
                        if (!this.wsConnectedNotificationSent || (nowMs - this.lastWsNotificationTime > 60000)) {
                            this.wsConnectedNotificationSent = true;
                            this.lastWsNotificationTime = nowMs;
                            this.notificationService.notify({
                                userId: this.currentUserId,
                                type: 'WEBSOCKET_CONNECTED',
                                channels: ['TELEGRAM', 'UI'],
                                data: {
                                    broker: 'DhanHQ',
                                    time: new Date()
                                }
                            }).catch((error) => {
                                // Silent error handling
                                this.logger.debug(`Failed to send WebSocket connection notification: ${error.message}`);
                            });
                        }
                    }

                    // Resolve the singleton promise! All queued awaiters proceed holding a valid `this.isConnected == true` status.
                    resolve();
                });

                this.ws.on('message', (data: WebSocket.Data) => {
                    if (!Buffer.isBuffer(data)) {
                        return;
                    }
                    this.handleMessage(data);
                });

                this.ws.on('error', (error: Error) => {
                    const errorMessage = error.message || String(error);
                    this.isConnecting = false;

                    // If it fails to open, clear the promise so next caller can try
                    this.connectionPromise = null;

                    // Check for rate limiting (HTTP 429)
                    if (
                        errorMessage.includes('429') ||
                        errorMessage.includes('Too Many Requests')
                    ) {
                        this.isRateLimited = true;
                        // Rate limit typically resets after 60 seconds, but we'll wait longer to be safe
                        this.rateLimitResetTime = Date.now() + 120000; // 2 minutes

                        // Log removed

                        // Stop all reconnection attempts
                        this.clearReconnectTimer();
                        this.reconnectAttempts = 0; // Reset attempts

                        // Schedule a retry after rate limit period
                        setTimeout(() => {
                            this.isRateLimited = false;
                            this.rateLimitResetTime = null;
                            // Rate limit expired
                        }, 120000); // 2 minutes

                        const rateLimitErr = new Error('Rate limited by DhanHQ - too many connection attempts');
                        this.notifyConnectionStatus('error', rateLimitErr);
                        reject(rateLimitErr);
                        return;
                    }

                    this.notifyConnectionStatus('error', error);
                    reject(error);
                });

                this.ws.on('close', (code: number, reason: Buffer) => {
                    const reasonStr = reason ? reason.toString() : 'No reason provided';
                    // Log removed
                    this.isConnected = false;
                    this.isConnecting = false;
                    this.stopPingPong();
                    this.notifyConnectionStatus('disconnected');

                    // Note: We do NOT reset the notification flag here because this close event
                    // triggers automatic reconnection. The flag should only be reset on manual disconnect.
                    // This prevents spam notifications during automatic reconnection attempts.

                    // Handle code 1006 (Abnormal Closure) - usually auth failure
                    if (code === 1006) {
                        this.reconnectAttempts++;
                        // Logs removed
                        if (this.reconnectAttempts >= 3) {
                            // Logs removed
                            this.clearReconnectTimer();
                            this.notifyConnectionStatus(
                                'error',
                                new Error(
                                    'Authentication failed - connection rejected by server after 3 attempts. Please verify your credentials.',
                                ),
                            );

                            return;
                        }
                        this.handleReconnect(false);
                        return;
                    }

                    // For other close codes, use normal reconnection logic
                    this.handleReconnect(true); // true = increment in handleReconnect
                });

                // Handle ping from server (keep connection alive)
                this.ws.on('ping', () => {
                    // WebSocket library automatically sends pong
                });

                this.ws.on('pong', () => {
                    // Ping-pong handled automatically
                });

            } catch (error) {
                this.isConnecting = false;
                this.connectionPromise = null;
                this.notifyConnectionStatus('error', error as Error);
                reject(error);
            }
        });

        return this.connectionPromise;
    }

    /**
     * Disconnect WebSocket connection
     */
    async disconnect(): Promise<void> {
        this.logger.warn(`[DEBUG] disconnect() triggered, tracing caller...`);
        this.logger.warn(new Error('Manual disconnect stack trace').stack);

        // Clear stored credentials on disconnect
        this.currentUserId = null;
        this.currentAccessToken = null;
        this.currentClientId = null;

        if (this.ws) {
            try {
                // Send disconnect request
                const disconnectRequest: DisconnectRequestDto = {
                    RequestCode: FeedRequestCode.DISCONNECT_FEED,
                };
                this.send(JSON.stringify(disconnectRequest));
            } catch (error) {
                // Silent error handling
            }

            this.ws.close();
            this.ws = null;
        }

        this.isConnected = false;
        this.connectionPromise = null;
        this.stopPingPong();
        this.clearReconnectTimer();

        // Reset WebSocket connected notification flag so it can send again on next connect
        this.wsConnectedNotificationSent = false;

        if (this.currentUserId) {
            this.notificationService.notify({
                userId: this.currentUserId,
                type: 'WEBSOCKET_DISCONNECTED',
                channels: ['TELEGRAM', 'UI'],
                data: {
                    broker: 'DhanHQ',
                    time: new Date()
                }
            }).catch(() => { });
        }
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

        // Split into batches of 100 (DhanHQ limit)
        const batchSize = 100;
        for (let i = 0; i < instruments.length; i += batchSize) {
            const batch = instruments.slice(i, i + batchSize);

            // Convert SecurityId to string (as per working example - DhanHQ expects string)
            const instrumentListForRequest = batch.map((inst) => ({
                ExchangeSegment: inst.ExchangeSegment,
                SecurityId: String(inst.SecurityId),
            }));

            const subscribeRequest = {
                RequestCode: requestCode,
                InstrumentCount: batch.length,
                InstrumentList: instrumentListForRequest,
            };

            // Track subscribed instruments
            batch.forEach((inst) => {
                const key = `${inst.ExchangeSegment}:${inst.SecurityId}`;
                const isNew = !this.subscribedInstruments.has(key);
                this.subscribedInstruments.add(key);

                // Logs removed
            });

            this.send(JSON.stringify(subscribeRequest));
        }

        // Logs removed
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
     * Get health metrics for system health monitoring
     */
    getHealthMetrics(): {
        connected: boolean;
        lastTickAt: Date | null;
        lastTickAgeSeconds: number;
        subscribedSymbolsCount: number;
        reconnectsLastHour: number;
        isReconnecting: boolean;
    } {
        const now = new Date();
        const lastTickAgeSeconds = this.lastTickAt
            ? Math.floor((now.getTime() - this.lastTickAt.getTime()) / 1000)
            : Number.MAX_SAFE_INTEGER;

        // Count reconnects in last hour
        const oneHourAgo = Date.now() - 60 * 60 * 1000;
        const reconnectsLastHour = this.reconnectTimestamps.filter(
            (ts) => ts.getTime() > oneHourAgo,
        ).length;

        return {
            connected: this.isConnected,
            lastTickAt: this.lastTickAt,
            lastTickAgeSeconds,
            subscribedSymbolsCount: this.subscribedInstruments.size,
            reconnectsLastHour,
            isReconnecting: this.isReconnecting,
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
            // Log removed
            return;
        }

        const buffer = data as Buffer;

        if (buffer.length < 8) {
            return;
        }

        const responseCode = buffer.readUInt8(0);

        try {
            switch (responseCode) {
                case FeedResponseCode.TICKER:
                    this.parseTickerPacket(buffer);
                    break;
                case FeedResponseCode.QUOTE:
                    this.parseQuotePacket(buffer);
                    break;
                case FeedResponseCode.OI_DATA:
                    this.parseOIDataPacket(buffer);
                    break;
                case FeedResponseCode.PREV_CLOSE:
                    this.parsePrevClosePacket(buffer);
                    break;
                case FeedResponseCode.FULL:
                    this.parseFullPacket(buffer);
                    break;
                case FeedResponseCode.DISCONNECT:
                    this.parseDisconnectPacket(buffer);
                    break;
            }
        } catch (error: any) {
            // Silent error handling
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

        // Log removed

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

        // Log removed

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

        // Log removed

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

        // Log removed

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

        // Log removed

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
        // Update last tick timestamp for health monitoring
        this.lastTickAt = new Date();

        // Throttle updates per instrument to prevent high CPU load
        const now = Date.now();
        const key = `${data.exchangeSegment}:${data.securityId}`;
        const lastEmit = this.lastEmitTimes.get(key) || 0;

        if (now - lastEmit < this.THROTTLE_MS) {
            return; // Skip this tick
        }

        this.lastEmitTimes.set(key, now);

        this.marketDataCallbacks.forEach((callback) => {
            try {
                callback(data);
            } catch (error) {
                // Silent error handling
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
                // Log removed
            }
        });
    }

    /**
     * Start ping-pong mechanism (server sends ping every 10 seconds)
     */
    private startPingPong(): void {
        // WebSocket library handles pong automatically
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
            return;
        }

        this.clearReconnectTimer();
        this.isReconnecting = true;

        // Increment only if requested (for 1006 errors, it's already incremented)
        if (shouldIncrement) {
            this.reconnectAttempts++;
        }

        // Use longer delays to avoid rate limiting
        // Start with 10 seconds, then 20, 30, etc. (instead of 5, 10, 15)
        const baseDelay = 10000; // 10 seconds minimum
        const delay = baseDelay * this.reconnectAttempts; // 10s, 20s, 30s...

        // Reconnection in progress

        this.reconnectTimer = setTimeout(() => {
            if (this.currentUserId) {
                this.connect(this.currentUserId).catch(() => {
                    // Silent error handling
                });
            }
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
