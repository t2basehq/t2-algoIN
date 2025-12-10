/**
 * Market Feed Worker Service
 * Monitors market data and compares with swing values
 * Triggers TP1/TP2 hit detection and logging
 */

import {
    Injectable,
    Logger,
    OnModuleInit,
    OnModuleDestroy,
    Inject,
    forwardRef,
} from '@nestjs/common';
import { DhanHQWebSocketService } from './dhanhq-websocket.service.js';
import {
    SwingEventsService,
    SwingUpdatedEvent,
} from './swing-events.service.js';
import { SupabaseService } from './supabase.service.js';
import { TelegramNotificationService } from './telegram-notification.service.js';
import { MarketGateway } from '../websocket/market.gateway.js';
import { logger } from '../utils/logger.js';

// Type-only import to avoid circular dependency at module load time
type HealthServiceType = import('./health.service.js').HealthService;

/**
 * Active order session for TP monitoring
 */
interface ActiveOrderSession {
    orderId: string;
    s1_sp_data: number | null;
    s2_sp_data: number | null;
    is_s2: boolean;
    exchangeSegment: string;
    securityId: string; // Order's own securityId
    spotExchangeSegment: string; // Exchange segment for spot price (NIFTY spot, MCX spot, or order's own)
    spotSecurityId: string; // SecurityId for spot price comparison (13 for NIFTY, 462523 for MCX, or order's own for NSE_EQ)
    tradingSymbol?: string; // Trading symbol for display
    is_tp1_hit: boolean;
    is_tp2_hit: boolean;
    previousPrice?: number; // Track previous price to detect crossing
    lastCheckedAt?: Date;
}

/**
 * Comparison lock to prevent duplicate processing
 */
interface ComparisonLock {
    orderId: string;
    lockedAt: Date;
    expiresAt: Date;
}

@Injectable()
export class MarketFeedWorkerService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(MarketFeedWorkerService.name);

    // In-memory active sessions: orderId -> ActiveOrderSession
    private activeSessions = new Map<string, ActiveOrderSession>();

    // Comparison locks to prevent duplicate processing
    private comparisonLocks = new Map<string, ComparisonLock>();

    // Store latest market data for order's own securities: "ExchangeSegment:SecurityId" -> price
    private orderSecurityPrices = new Map<string, number>();

    // Lock expiration time (5 seconds)
    private readonly LOCK_EXPIRY_MS = 5000;

    // Price comparison tolerance (0.01 for 2 decimal places)
    private readonly PRICE_TOLERANCE = 0.01;

    // Test mode flag
    private testMode = false;

    private healthService: HealthServiceType | null = null;

    constructor(
        private readonly dhanWebSocketService: DhanHQWebSocketService,
        private readonly swingEventsService: SwingEventsService,
        private readonly supabaseService: SupabaseService,
        private readonly telegramNotificationService: TelegramNotificationService,
        @Inject(forwardRef(() => MarketGateway))
        private readonly marketGateway: MarketGateway,
    ) {}

    /**
     * Set HealthService (called after initialization to avoid circular dependency)
     */
    setHealthService(service: HealthServiceType | null): void {
        this.healthService = service;
    }

    async onModuleInit() {
        // Subscribe to swing:updated events
        this.swingEventsService.onSwingUpdated((event) => {
            this.handleSwingUpdated(event);
        });

        // Subscribe to market data from DhanHQ
        this.dhanWebSocketService.onMarketData((data) => {
            this.handleMarketData(data);
        });

        // Load existing active sessions from database
        await this.loadActiveSessionsFromDatabase();
    }

    async onModuleDestroy() {
        // Cleanup if needed
    }

    /**
     * Load active sessions from database (orders with swings but not yet hit)
     */
    private async loadActiveSessionsFromDatabase(): Promise<void> {
        try {
            if (!this.supabaseService.isDatabaseConnected()) {
                return;
            }

            const client = this.supabaseService.getClient();
            if (!client) {
                return;
            }

            // Fetch orders with swings that haven't been hit yet
            // Orders with s1_sp_data or s2_sp_data, and where TP1/TP2 haven't been hit
            const { data, error } = await client
                .from('trade_orders')
                .select('*')
                .or('s1_sp_data.not.is.null,s2_sp_data.not.is.null')
                .or(
                    'is_tp1_hit.is.null,is_tp1_hit.eq.false,is_tp2_hit.is.null,is_tp2_hit.eq.false',
                );

            if (error) {
                // Log removed
                return;
            }

            if (data && data.length > 0) {
                data.forEach((order: any) => {
                    if (
                        order.exchange_segment &&
                        order.securityid &&
                        (order.s1_sp_data || order.s2_sp_data)
                    ) {
                        // Get spot instrument mapping
                        const spotMapping = this.getSpotInstrumentMapping(
                            order.exchange_segment,
                            String(order.securityid),
                        );

                        this.addOrUpdateSession({
                            orderId: order.order_id,
                            s1_sp_data: order.s1_sp_data,
                            s2_sp_data: order.s2_sp_data,
                            is_s2: order.is_s2 || false,
                            exchangeSegment: order.exchange_segment,
                            securityId: String(order.securityid),
                            spotExchangeSegment:
                                spotMapping.spotExchangeSegment,
                            spotSecurityId: spotMapping.spotSecurityId,
                            tradingSymbol: order.trading_symbol || 'N/A',
                            is_tp1_hit: order.is_tp1_hit || false,
                            is_tp2_hit: order.is_tp2_hit || false,
                        });
                    }
                });

                // Log removed
            }
        } catch (error: any) {
            // Log removed
        }
    }

    /**
     * Get spot instrument mapping for an order
     * For NSE_FNO -> NIFTY spot (13)
     * For MCX_COMM/MCX_COM -> MCX spot (462523)
     * For NSE_EQ -> use order's own securityId
     */
    private getSpotInstrumentMapping(
        exchangeSegment: string,
        orderSecurityId: string,
    ): { spotExchangeSegment: string; spotSecurityId: string } {
        // Normalize exchange segment
        const normalized =
            exchangeSegment === 'MCX_COMM' || exchangeSegment === 'MCX_COM'
                ? 'MCX_COM'
                : exchangeSegment;

        switch (normalized) {
            case 'NSE_FNO':
                // Use NIFTY spot
                return {
                    spotExchangeSegment: 'IDX_I', // NIFTY is in IDX_I segment
                    spotSecurityId: '13',
                };
            case 'MCX_COM':
                // Use MCX spot
                return {
                    spotExchangeSegment: 'MCX_COM',
                    spotSecurityId: '462523',
                };
            case 'NSE_EQ':
                // Use order's own securityId
                return {
                    spotExchangeSegment: 'NSE_EQ',
                    spotSecurityId: String(orderSecurityId),
                };
            default:
                // Fallback to order's own
                return {
                    spotExchangeSegment: normalized,
                    spotSecurityId: String(orderSecurityId),
                };
        }
    }

    /**
     * Handle swing:updated event
     */
    private async handleSwingUpdated(event: SwingUpdatedEvent): Promise<void> {
        try {
            // Only add session if swing data exists
            if (event.s1_sp_data || event.s2_sp_data) {
                if (!event.exchangeSegment || !event.securityId) {
                    return;
                }

                // Fetch trading symbol and TP hit status from database
                let tradingSymbol = 'N/A';
                let is_tp1_hit = false;
                let is_tp2_hit = false;

                // Always load TP hit status from database first (database is source of truth)
                // This ensures that when swing is deleted and re-added, we use the correct TP hit status
                try {
                    if (this.supabaseService.isDatabaseConnected()) {
                        const client = this.supabaseService.getClient();
                        if (client) {
                            const { data } = await client
                                .from('trade_orders')
                                .select(
                                    'trading_symbol, is_tp1_hit, is_tp2_hit',
                                )
                                .eq('order_id', event.orderId)
                                .single();
                            if (data) {
                                if (data.trading_symbol) {
                                    tradingSymbol = data.trading_symbol;
                                }
                                // Load TP hit status from database (database is source of truth)
                                // This ensures deleted and re-added swings get correct status
                                is_tp1_hit = data.is_tp1_hit === true;
                                is_tp2_hit = data.is_tp2_hit === true;
                            }
                        }
                    }
                } catch (dbError: any) {
                    // If database query fails, fallback to existing session values
                    const existingSession = this.activeSessions.get(
                        event.orderId,
                    );
                    if (existingSession) {
                        is_tp1_hit = existingSession.is_tp1_hit;
                        is_tp2_hit = existingSession.is_tp2_hit;
                    }
                }

                // Get spot instrument mapping
                const spotMapping = this.getSpotInstrumentMapping(
                    event.exchangeSegment,
                    String(event.securityId),
                );

                this.addOrUpdateSession({
                    orderId: event.orderId,
                    s1_sp_data: event.s1_sp_data,
                    s2_sp_data: event.s2_sp_data,
                    is_s2: event.is_s2,
                    exchangeSegment: event.exchangeSegment,
                    securityId: String(event.securityId),
                    spotExchangeSegment: spotMapping.spotExchangeSegment,
                    spotSecurityId: spotMapping.spotSecurityId,
                    tradingSymbol: tradingSymbol,
                    is_tp1_hit: is_tp1_hit,
                    is_tp2_hit: is_tp2_hit,
                });
            } else {
                // Remove session if no swing data
                this.removeSession(event.orderId);
            }
        } catch (error: any) {
            // Log removed
        }
    }

    /**
     * Add or update active session
     */
    private addOrUpdateSession(session: ActiveOrderSession): void {
        // Use TP hit status from session parameter (loaded from database)
        // This ensures that when swing is deleted and re-added, we use the correct status
        // Database is the source of truth, so we trust the session values
        const is_tp1_hit = session.is_tp1_hit;
        const is_tp2_hit = session.is_tp2_hit;

        this.activeSessions.set(session.orderId, {
            ...session,
            is_tp1_hit: is_tp1_hit,
            is_tp2_hit: is_tp2_hit,
            lastCheckedAt: new Date(),
        });

        // Log only when swing 1 is set
        if (session.s1_sp_data !== null && session.s1_sp_data !== undefined) {
            this.logger.log(
                `SWING 1 SET: Order ${session.orderId} | S1: ${session.s1_sp_data} | Spot Instrument: ${session.spotExchangeSegment}:${session.spotSecurityId}`,
            );
        }

        // Log when swing 2 is set
        if (session.s2_sp_data !== null && session.s2_sp_data !== undefined) {
            if (is_tp1_hit && !is_tp2_hit) {
                this.logger.log(
                    `SWING 2 SET: Order ${session.orderId} | S2: ${session.s2_sp_data} | TP1 already hit, comparing Swing 2`,
                );
            } else if (is_tp1_hit && is_tp2_hit) {
                this.logger.log(
                    `SWING 2 SET: Order ${session.orderId} | S2: ${session.s2_sp_data} | TP1 and TP2 already hit, not comparing`,
                );
            } else if (!is_tp1_hit) {
                this.logger.log(
                    `SWING 2 SET: Order ${session.orderId} | S2: ${session.s2_sp_data} | Waiting for TP1 hit before comparing Swing 2`,
                );
            }
        }
    }

    /**
     * Remove active session
     */
    private removeSession(orderId: string): void {
        if (this.activeSessions.has(orderId)) {
            this.activeSessions.delete(orderId);
            this.logger.log(`Removed active session for order: ${orderId}`);
        }
    }

    /**
     * Stop comparing for a specific order (public method)
     */
    stopComparing(orderId: string): boolean {
        if (this.activeSessions.has(orderId)) {
            this.removeSession(orderId);
            this.logger.log(`Stopped comparing for order: ${orderId}`);
            return true;
        }
        this.logger.warn(`No active session found for order: ${orderId}`);
        return false;
    }

    /**
     * Check if an order is actively being compared
     */
    isOrderBeingCompared(orderId: string): boolean {
        return this.activeSessions.has(orderId);
    }

    /**
     * Check which swing is being compared for an order
     * Returns 's1', 's2', or null
     */
    getComparingSwing(orderId: string): 's1' | 's2' | null {
        const session = this.activeSessions.get(orderId);
        if (!session) {
            return null;
        }

        // If TP1 not hit, Swing 1 is being compared
        if (!session.is_tp1_hit && session.s1_sp_data !== null) {
            return 's1';
        }

        // If TP1 hit but TP2 not hit and S2 enabled, Swing 2 is being compared
        if (
            session.is_tp1_hit &&
            !session.is_tp2_hit &&
            session.is_s2 &&
            session.s2_sp_data !== null
        ) {
            return 's2';
        }

        return null;
    }

    /**
     * Handle market data from DhanHQ
     */
    private handleMarketData(data: any): void {
        try {
            if (!data || !data.securityId || !data.exchangeSegment) {
                return;
            }

            const spotPrice = data.lastTradedPrice;
            if (!spotPrice || spotPrice === 0) {
                return;
            }

            // Normalize exchange segment
            let normalizedSegment = data.exchangeSegment;
            if (data.exchangeSegment === 'UNKNOWN_0') {
                normalizedSegment = 'IDX_I';
            }

            const securityId =
                typeof data.securityId === 'string'
                    ? parseInt(data.securityId, 10)
                    : data.securityId;

            // Store price for order's own securities (for logging when TP1 is hit)
            // This tracks live prices of all securities we receive data for
            const orderSecurityKey = `${normalizedSegment}:${securityId}`;
            this.orderSecurityPrices.set(orderSecurityKey, spotPrice);

            // Find all sessions matching this spot instrument
            // Compare with spotExchangeSegment and spotSecurityId
            // Include sessions where:
            // 1. TP1 not hit yet (for Swing 1 comparison)
            // 2. TP1 hit but TP2 not hit and S2 enabled (for Swing 2 comparison)
            const matchingSessions = Array.from(
                this.activeSessions.values(),
            ).filter((session) => {
                const matchesInstrument =
                    session.spotExchangeSegment === normalizedSegment &&
                    String(session.spotSecurityId) === String(securityId);

                if (!matchesInstrument) {
                    return false;
                }

                // If TP1 not hit, include for Swing 1 comparison
                if (!session.is_tp1_hit) {
                    return true;
                }

                // If TP1 hit, only include if S2 is enabled and TP2 not hit yet
                if (
                    session.is_tp1_hit &&
                    session.is_s2 &&
                    session.s2_sp_data !== null &&
                    session.s2_sp_data !== undefined &&
                    !session.is_tp2_hit
                ) {
                    return true;
                }

                return false;
            });

            if (matchingSessions.length === 0) {
                return;
            }

            // Compare spot price with swing values for each matching session
            matchingSessions.forEach((session) => {
                this.compareAndCheckTP(session, spotPrice, normalizedSegment);
            });
        } catch (error: any) {
            // Log removed
        }
    }

    /**
     * Compare spot price with swing values and check for TP hit
     */
    private async compareAndCheckTP(
        session: ActiveOrderSession,
        spotPrice: number,
        exchangeSegment: string,
    ): Promise<void> {
        // Check if locked (prevent duplicate processing)
        if (this.isLocked(session.orderId)) {
            return;
        }

        // Acquire lock
        this.acquireLock(session.orderId);

        // Send heartbeat for TP engine
        if (this.healthService) {
            this.healthService.updateWorkerHeartbeat('tpEngine');
        }

        try {
            // Check TP1 (S1 swing)
            if (
                session.s1_sp_data !== null &&
                session.s1_sp_data !== undefined &&
                !session.is_tp1_hit
            ) {
                // Log price comparison
                this.logger.log(
                    `PRICE COMPARING: Order ${session.orderId} | Spot Price: ${spotPrice} | Previous Price: ${session.previousPrice || 'N/A'} | S1 Swing: ${session.s1_sp_data}`,
                );

                const isMatch = this.isPriceMatch(
                    spotPrice,
                    session.s1_sp_data,
                    session.previousPrice,
                );

                if (isMatch) {
                    await this.handleTP1Hit(session, spotPrice);
                    // Stop Swing 1 comparison for this order once TP1 is hit
                    session.is_tp1_hit = true;
                    this.logger.log(
                        `COMPARISON STOPPED S1: Order ${session.orderId} - TP1 hit, Swing 1 comparison stopped. ${session.is_s2 && session.s2_sp_data ? 'Continuing with Swing 2 comparison.' : ''}`,
                    );
                    // Don't return - continue to check Swing 2 if enabled
                }

                // Update previous price for next comparison
                session.previousPrice = spotPrice;
            }

            // Check TP2 (S2 swing) only if S2 is enabled and TP1 already hit
            // This comparison continues even after TP1 is hit
            if (
                session.is_s2 &&
                session.s2_sp_data !== null &&
                session.s2_sp_data !== undefined &&
                session.is_tp1_hit &&
                !session.is_tp2_hit
            ) {
                // Log price comparison for TP2 (continues after TP1 is hit)
                this.logger.log(
                    `PRICE COMPARING TP2: Order ${session.orderId} | Spot Price: ${spotPrice} | Previous Price: ${session.previousPrice || 'N/A'} | S2 Swing: ${session.s2_sp_data}`,
                );

                const isMatch = this.isPriceMatch(
                    spotPrice,
                    session.s2_sp_data,
                    session.previousPrice,
                );

                if (isMatch) {
                    await this.handleTP2Hit(session, spotPrice);
                    session.is_tp2_hit = true;
                    this.logger.log(
                        `COMPARISON STOPPED TP2: Order ${session.orderId} - TP2 hit, all comparisons stopped`,
                    );
                    return; // Stop all comparisons after TP2 is hit
                }

                // Update previous price for next comparison
                session.previousPrice = spotPrice;
            }
        } catch (error: any) {
            // Log removed
        } finally {
            // Release lock after a delay (to prevent rapid re-processing)
            setTimeout(() => {
                this.releaseLock(session.orderId);
            }, 1000);
        }
    }

    /**
     * Check if price matches or has crossed swing value
     * Uses two methods:
     * 1. Tolerance check: if price is within tolerance of swing value
     * 2. Crossing detection: if price crossed the swing value (jumped past it)
     */
    private isPriceMatch(
        spotPrice: number,
        swingPrice: number,
        previousPrice?: number,
    ): boolean {
        // Method 1: Check if price is within tolerance
        const difference = Math.abs(spotPrice - swingPrice);
        if (difference <= this.PRICE_TOLERANCE) {
            return true;
        }

        // Method 2: Check if price crossed the swing value
        // This handles cases where price jumps past the swing without hitting it exactly
        if (previousPrice !== undefined && previousPrice !== null) {
            // Price crossed from below: previous < swing <= current
            if (previousPrice < swingPrice && spotPrice >= swingPrice) {
                return true;
            }
            // Price crossed from above: previous > swing >= current
            if (previousPrice > swingPrice && spotPrice <= swingPrice) {
                return true;
            }
        }

        return false;
    }

    /**
     * Handle TP1 hit
     */
    private async handleTP1Hit(
        session: ActiveOrderSession,
        spotPrice: number,
    ): Promise<void> {
        try {
            // Get order's own security live price
            const orderSecurityKey = `${session.exchangeSegment}:${session.securityId}`;
            const orderSecurityPrice =
                this.orderSecurityPrices.get(orderSecurityKey) || null;

            // Get current timestamp
            const hitTimestamp = new Date();
            const timestampStr = hitTimestamp.toISOString();

            // Log TP1 hit with both spot price and order's own security price
            const logMessage = `TP1 HIT ============ Order: ${session.orderId}, Spot Price: ${spotPrice}, Order Security Price: ${orderSecurityPrice !== null ? orderSecurityPrice : 'N/A'}, S1 Swing: ${session.s1_sp_data}, Time: ${timestampStr}`;
            this.logger.log(logMessage);

            // Update database with spot price, order security price, and timestamp
            const updatedOrderData = await this.updateTP1HitInDatabase(
                session.orderId,
                spotPrice,
                orderSecurityPrice,
                hitTimestamp,
            );

            // Update session
            session.is_tp1_hit = true;
            session.lastCheckedAt = hitTimestamp;

            // Emit WebSocket event to frontend for notification
            try {
                const tradingSymbol = session.tradingSymbol || 'N/A';
                const swingValue = session.s1_sp_data;
                const formattedMessage = `TP1 hit for ${tradingSymbol} at price ${swingValue} price in Spot`;

                this.marketGateway.server.emit('tp1-hit', {
                    orderId: session.orderId,
                    spotPrice: spotPrice,
                    orderSecurityPrice: orderSecurityPrice,
                    swingValue: swingValue,
                    tradingSymbol: tradingSymbol,
                    message: formattedMessage,
                    timestamp: timestampStr,
                });
            } catch (emitError: any) {
                // Log removed - silent error handling
            }

            // Emit order_update event to immediately update frontend order data
            try {
                if (updatedOrderData) {
                    const formattedOrder =
                        this.formatOrderFromDatabase(updatedOrderData);
                    this.marketGateway.server.emit('order_update', {
                        type: 'order_update',
                        orderId: session.orderId,
                        order: formattedOrder,
                        timestamp: timestampStr,
                    });
                    this.logger.debug(
                        `Emitted order_update event for TP1 hit on order ${session.orderId}`,
                    );
                }
            } catch (orderUpdateError: any) {
                // Silent error handling - don't fail TP hit processing if order update emission fails
                this.logger.debug(
                    `Failed to emit order_update event for TP1 hit: ${orderUpdateError.message}`,
                );
            }

            // Create notification in database and send Telegram notification for the order owner
            try {
                if (this.supabaseService.isDatabaseConnected()) {
                    const client = this.supabaseService.getClient();
                    if (client) {
                        // Fetch order to get user_id
                        const { data: orderData } = await client
                            .from('trade_orders')
                            .select('user_id, trading_symbol')
                            .eq('order_id', session.orderId)
                            .single();

                        if (orderData?.user_id) {
                            const tradingSymbol =
                                orderData.trading_symbol ||
                                session.tradingSymbol ||
                                'N/A';
                            const swingValue = session.s1_sp_data!;
                            const notificationMessage = `TP1 hit for ${tradingSymbol} at price ₹${swingValue} in Spot`;

                            // Save notification to database
                            await this.supabaseService.createNotification(
                                orderData.user_id,
                                {
                                    message: notificationMessage,
                                    type: 'success',
                                    title: 'TP1 Hit',
                                    metadata: {
                                        source: 'tp_hit',
                                        tp_type: 'TP1',
                                        order_id: session.orderId,
                                        trading_symbol: tradingSymbol,
                                        swing_value: swingValue,
                                        spot_price: spotPrice,
                                        order_security_price:
                                            orderSecurityPrice,
                                        timestamp: timestampStr,
                                    },
                                },
                            );

                            this.logger.debug(
                                `Notification saved to database for TP1 hit on order ${session.orderId}`,
                            );

                            // Send Telegram notification to the order owner
                            try {
                                await this.telegramNotificationService.sendSwingTPHitNotification(
                                    orderData.user_id,
                                    'TP1',
                                    {
                                        orderId: session.orderId,
                                        tradingSymbol: tradingSymbol,
                                        swingValue: swingValue,
                                        spotPrice: spotPrice,
                                        orderSecurityPrice: orderSecurityPrice,
                                    },
                                );
                                this.logger.debug(
                                    `Telegram notification sent for TP1 hit on order ${session.orderId} to user ${orderData.user_id}`,
                                );
                            } catch (telegramError: any) {
                                // Silent error handling - don't fail TP hit processing if Telegram fails
                                this.logger.debug(
                                    `Failed to send Telegram notification for TP1 hit: ${telegramError.message}`,
                                );
                            }
                        } else {
                            this.logger.debug(
                                `No user_id found for order ${session.orderId}, skipping notification`,
                            );
                        }
                    }
                }
            } catch (notificationError: any) {
                // Silent error handling - don't fail TP hit processing if notification save fails
                this.logger.debug(
                    `Failed to save notification to database for TP1 hit: ${notificationError.message}`,
                );
            }
        } catch (error: any) {
            // Log removed
        }
    }

    /**
     * Handle TP2 hit
     */
    private async handleTP2Hit(
        session: ActiveOrderSession,
        spotPrice: number,
    ): Promise<void> {
        try {
            // Get order's own security live price
            const orderSecurityKey = `${session.exchangeSegment}:${session.securityId}`;
            const orderSecurityPrice =
                this.orderSecurityPrices.get(orderSecurityKey) || null;

            // Get current timestamp
            const hitTimestamp = new Date();
            const timestampStr = hitTimestamp.toISOString();

            // Log TP2 hit with both spot price and order's own security price
            const logMessage = `TP2 HIT ============ Order: ${session.orderId}, Spot Price: ${spotPrice}, Order Security Price: ${orderSecurityPrice !== null ? orderSecurityPrice : 'N/A'}, S2 Swing: ${session.s2_sp_data}, Time: ${timestampStr}`;
            this.logger.log(logMessage);

            // Update database with spot price, order security price, and timestamp
            const updatedOrderData = await this.updateTP2HitInDatabase(
                session.orderId,
                spotPrice,
                orderSecurityPrice,
                hitTimestamp,
            );

            // Update session
            session.is_tp2_hit = true;
            session.lastCheckedAt = hitTimestamp;

            // Emit WebSocket event to frontend for notification
            try {
                const tradingSymbol = session.tradingSymbol || 'N/A';
                const swingValue = session.s2_sp_data;
                const formattedMessage = `TP2 hit for ${tradingSymbol} at price ${swingValue} price in Spot`;

                this.marketGateway.server.emit('tp2-hit', {
                    orderId: session.orderId,
                    spotPrice: spotPrice,
                    orderSecurityPrice: orderSecurityPrice,
                    swingValue: swingValue,
                    tradingSymbol: tradingSymbol,
                    message: formattedMessage,
                    timestamp: timestampStr,
                });
            } catch (emitError: any) {
                // Log removed - silent error handling
            }

            // Emit order_update event to immediately update frontend order data
            try {
                if (updatedOrderData) {
                    const formattedOrder =
                        this.formatOrderFromDatabase(updatedOrderData);
                    this.marketGateway.server.emit('order_update', {
                        type: 'order_update',
                        orderId: session.orderId,
                        order: formattedOrder,
                        timestamp: timestampStr,
                    });
                    this.logger.debug(
                        `Emitted order_update event for TP2 hit on order ${session.orderId}`,
                    );
                }
            } catch (orderUpdateError: any) {
                // Silent error handling - don't fail TP hit processing if order update emission fails
                this.logger.debug(
                    `Failed to emit order_update event for TP2 hit: ${orderUpdateError.message}`,
                );
            }

            // Create notification in database and send Telegram notification for the order owner
            try {
                if (this.supabaseService.isDatabaseConnected()) {
                    const client = this.supabaseService.getClient();
                    if (client) {
                        // Fetch order to get user_id
                        const { data: orderData } = await client
                            .from('trade_orders')
                            .select('user_id, trading_symbol')
                            .eq('order_id', session.orderId)
                            .single();

                        if (orderData?.user_id) {
                            const tradingSymbol =
                                orderData.trading_symbol ||
                                session.tradingSymbol ||
                                'N/A';
                            const swingValue = session.s2_sp_data!;
                            const notificationMessage = `TP2 hit for ${tradingSymbol} at price ₹${swingValue} in Spot`;

                            // Save notification to database
                            await this.supabaseService.createNotification(
                                orderData.user_id,
                                {
                                    message: notificationMessage,
                                    type: 'success',
                                    title: 'TP2 Hit',
                                    metadata: {
                                        source: 'tp_hit',
                                        tp_type: 'TP2',
                                        order_id: session.orderId,
                                        trading_symbol: tradingSymbol,
                                        swing_value: swingValue,
                                        spot_price: spotPrice,
                                        order_security_price:
                                            orderSecurityPrice,
                                        timestamp: timestampStr,
                                    },
                                },
                            );

                            this.logger.debug(
                                `Notification saved to database for TP2 hit on order ${session.orderId}`,
                            );

                            // Send Telegram notification to the order owner
                            try {
                                await this.telegramNotificationService.sendSwingTPHitNotification(
                                    orderData.user_id,
                                    'TP2',
                                    {
                                        orderId: session.orderId,
                                        tradingSymbol: tradingSymbol,
                                        swingValue: swingValue,
                                        spotPrice: spotPrice,
                                        orderSecurityPrice: orderSecurityPrice,
                                    },
                                );
                                this.logger.debug(
                                    `Telegram notification sent for TP2 hit on order ${session.orderId} to user ${orderData.user_id}`,
                                );
                            } catch (telegramError: any) {
                                // Silent error handling - don't fail TP hit processing if Telegram fails
                                this.logger.debug(
                                    `Failed to send Telegram notification for TP2 hit: ${telegramError.message}`,
                                );
                            }
                        } else {
                            this.logger.debug(
                                `No user_id found for order ${session.orderId}, skipping notification`,
                            );
                        }
                    }
                }
            } catch (notificationError: any) {
                // Silent error handling - don't fail TP hit processing if notification save fails
                this.logger.debug(
                    `Failed to save notification to database for TP2 hit: ${notificationError.message}`,
                );
            }
        } catch (error: any) {
            // Log removed
        }
    }

    /**
     * Update TP1 hit in database
     */
    private async updateTP1HitInDatabase(
        orderId: string,
        spotPrice: number,
        orderSecurityPrice: number | null,
        hitTimestamp: Date,
    ): Promise<any | null> {
        if (!this.supabaseService.isDatabaseConnected()) {
            return null;
        }

        const client = this.supabaseService.getClient();
        if (!client) {
            return null;
        }

        try {
            const updateData: any = {
                is_tp1_hit: true,
                tp1_hit_at: hitTimestamp.toISOString(),
            };

            // Add order security price if available
            if (
                orderSecurityPrice !== null &&
                orderSecurityPrice !== undefined
            ) {
                updateData.tp1_premium_price = orderSecurityPrice;
                updateData.tp1_premium_price_hit_at =
                    hitTimestamp.toISOString();
            }

            const { data, error } = await client
                .from('trade_orders')
                .update(updateData)
                .eq('order_id', orderId)
                .select()
                .single();

            if (error) {
                throw error;
            }

            return data;
        } catch (error: any) {
            throw error;
        }
    }

    /**
     * Update TP2 hit in database
     */
    private async updateTP2HitInDatabase(
        orderId: string,
        spotPrice: number,
        orderSecurityPrice: number | null,
        hitTimestamp: Date,
    ): Promise<any | null> {
        if (!this.supabaseService.isDatabaseConnected()) {
            return null;
        }

        const client = this.supabaseService.getClient();
        if (!client) {
            return null;
        }

        try {
            const updateData: any = {
                is_tp2_hit: true,
                tp2_hit_at: hitTimestamp.toISOString(),
            };

            // Add order security price if available
            if (
                orderSecurityPrice !== null &&
                orderSecurityPrice !== undefined
            ) {
                updateData.tp2_premium_price = orderSecurityPrice;
                updateData.tp2_premium_price_hit_at =
                    hitTimestamp.toISOString();
            }

            const { data, error } = await client
                .from('trade_orders')
                .update(updateData)
                .eq('order_id', orderId)
                .select()
                .single();

            if (error) {
                throw error;
            }

            return data;
        } catch (error: any) {
            throw error;
        }
    }

    /**
     * Format order from database format to frontend format
     */
    formatOrderFromDatabase(dbOrder: any): any {
        const tradingSymbol = dbOrder.trading_symbol || 'N/A';
        const orderId = dbOrder.order_id || '';
        const orderStatus = dbOrder.order_status || 'UNKNOWN';
        const quantity = dbOrder.quantity || 0;
        const price = dbOrder.price || 0;
        const filledQuantity = dbOrder.filled_qty || 0;
        const averagePrice = dbOrder.avg_trading_price || 0;

        // Check if order is actively being compared
        const comparingSwing = this.getComparingSwing(orderId) ?? null;
        const isComparingS1 = comparingSwing === 's1';
        const isComparingS2 = comparingSwing === 's2';

        // Map database fields to order interface
        return {
            // Core identification
            orderId,
            orderStatus,
            orderType: dbOrder.order_type,
            exchangeSegment: dbOrder.exchange_segment,
            securityId: dbOrder.securityid,
            symbol: tradingSymbol,
            tradingsymbol: tradingSymbol,
            tradingSymbol: tradingSymbol,
            transactionType: dbOrder.transaction_type,
            // Quantity and pricing
            quantity,
            price,
            filledQuantity,
            averagePrice,
            // Additional database fields
            s1_sp_data:
                dbOrder.s1_sp_data != null ? Number(dbOrder.s1_sp_data) : null,
            s2_sp_data:
                dbOrder.s2_sp_data != null ? Number(dbOrder.s2_sp_data) : null,
            is_s2: dbOrder.is_s2,
            // TP hit tracking fields
            is_tp1_hit: dbOrder.is_tp1_hit || false,
            is_tp2_hit: dbOrder.is_tp2_hit || false,
            tp1_hit_at: dbOrder.tp1_hit_at || null,
            tp2_hit_at: dbOrder.tp2_hit_at || null,
            // Comparison status
            isComparingS1,
            isComparingS2,
            // Include any other fields from database
            ...Object.keys(dbOrder).reduce((acc, key) => {
                const mappedKeys = [
                    'id',
                    'order_id',
                    'transaction_type',
                    'order_status',
                    'exchange_segment',
                    'order_type',
                    'trading_symbol',
                    'securityid',
                    'quantity',
                    'price',
                    'filled_qty',
                    'avg_trading_price',
                    's1_sp_data',
                    's2_sp_data',
                    'is_s2',
                    'is_tp1_hit',
                    'is_tp2_hit',
                    'tp1_hit_at',
                    'tp2_hit_at',
                ];
                if (!mappedKeys.includes(key)) {
                    acc[key] = dbOrder[key];
                }
                return acc;
            }, {} as any),
        };
    }

    /**
     * Send Telegram notification to all users with telegram_chat_id
     */
    private async sendTelegramNotificationToAllUsers(
        tpType: 'TP1' | 'TP2',
        orderData: {
            orderId: string;
            tradingSymbol: string;
            swingValue: number;
            spotPrice: number;
            orderSecurityPrice?: number | null;
        },
    ): Promise<void> {
        try {
            if (!this.supabaseService.isDatabaseConnected()) {
                return;
            }

            const client = this.supabaseService.getClient();
            if (!client) {
                return;
            }

            // Get all users with telegram_chat_id
            const { data: profiles, error } = await client
                .from('profiles')
                .select('id, telegram_chat_id')
                .not('telegram_chat_id', 'is', null);

            if (error) {
                this.logger.error(
                    `Failed to fetch users for Telegram notification: ${error.message}`,
                );
                return;
            }

            if (!profiles || profiles.length === 0) {
                this.logger.debug('No users with telegram_chat_id found');
                return;
            }

            // Send notification to all users with telegram_chat_id
            const userIds = profiles.map((p) => p.id).filter((id) => id);

            await Promise.allSettled(
                userIds.map((userId) =>
                    this.telegramNotificationService.sendSwingTPHitNotification(
                        userId,
                        tpType,
                        orderData,
                    ),
                ),
            );
        } catch (error: any) {
            this.logger.error(
                `Error sending Telegram notifications to all users: ${error.message}`,
            );
        }
    }

    /**
     * Lock management for idempotency
     */
    private acquireLock(orderId: string): void {
        const now = new Date();
        this.comparisonLocks.set(orderId, {
            orderId,
            lockedAt: now,
            expiresAt: new Date(now.getTime() + this.LOCK_EXPIRY_MS),
        });
    }

    private releaseLock(orderId: string): void {
        this.comparisonLocks.delete(orderId);
    }

    private isLocked(orderId: string): boolean {
        const lock = this.comparisonLocks.get(orderId);
        if (!lock) {
            return false;
        }

        // Check if lock expired
        if (new Date() > lock.expiresAt) {
            this.comparisonLocks.delete(orderId);
            return false;
        }

        return true;
    }

    /**
     * Enable/disable test mode
     */
    setTestMode(enabled: boolean): void {
        this.testMode = enabled;
    }

    /**
     * Get active sessions count (for monitoring)
     */
    getActiveSessionsCount(): number {
        return this.activeSessions.size;
    }

    /**
     * Get active sessions (for debugging)
     */
    getActiveSessions(): Map<string, ActiveOrderSession> {
        return new Map(this.activeSessions);
    }
}
