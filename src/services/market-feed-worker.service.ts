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
import { OrdersService } from './orders.service.js';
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
    is_tp2_fail: boolean; // Flag set when entry price equals current security price (stops TP2 comparison)
    previousPrice?: number; // Track previous price to detect crossing
    entryPrice?: number; // Entry price from order (for LIMIT order execution check)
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

    private ordersService: OrdersService | null = null;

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

    /**
     * Set OrdersService (called after initialization to avoid circular dependency)
     */
    setOrdersService(service: OrdersService | null): void {
        this.ordersService = service;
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
    /**
     * Get current day start and end timestamps in IST (Indian Standard Time)
     * Returns start of day (00:00:00) and end of day (23:59:59) in IST
     */
    private getCurrentDayIST(): { start: string; end: string } {
        const now = new Date();
        
        // Convert to IST (UTC+5:30)
        const istOffset = 5.5 * 60 * 60 * 1000; // IST offset in milliseconds
        const istTime = new Date(now.getTime() + istOffset);
        
        // Get start of day in IST (00:00:00)
        const startOfDay = new Date(istTime);
        startOfDay.setUTCHours(0, 0, 0, 0);
        const startIST = new Date(startOfDay.getTime() - istOffset);
        
        // Get end of day in IST (23:59:59.999)
        const endOfDay = new Date(istTime);
        endOfDay.setUTCHours(23, 59, 59, 999);
        const endIST = new Date(endOfDay.getTime() - istOffset);
        
        return {
            start: startIST.toISOString(),
            end: endIST.toISOString(),
        };
    }

    /**
     * Check if an order is from the current day
     * Uses order_entry_time if available, otherwise falls back to created_at
     */
    private isOrderFromCurrentDay(order: any, dayStart: string, dayEnd: string): boolean {
        const orderDate = order.order_entry_time || order.created_at;
        if (!orderDate) {
            return false;
        }
        const orderDateObj = new Date(orderDate);
        const startDate = new Date(dayStart);
        const endDate = new Date(dayEnd);
        return orderDateObj >= startDate && orderDateObj <= endDate;
    }

    private async loadActiveSessionsFromDatabase(): Promise<void> {
        try {
            if (!this.supabaseService.isDatabaseConnected()) {
                return;
            }

            const client = this.supabaseService.getClient();
            if (!client) {
                return;
            }

            // Get current day start and end timestamps in IST
            const { start: dayStart, end: dayEnd } = this.getCurrentDayIST();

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
                // Filter orders to only include current day orders
                const currentDayOrders = data.filter((order: any) =>
                    this.isOrderFromCurrentDay(order, dayStart, dayEnd),
                );

                currentDayOrders.forEach((order: any) => {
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
                            is_tp2_fail: order.is_tp2_fail || false,
                            entryPrice:
                                order.price !== null &&
                                order.price !== undefined
                                    ? Number(order.price)
                                    : undefined,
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

                // Fetch trading symbol, TP hit status, entry price, and is_tp2_fail from database
                let tradingSymbol = 'N/A';
                let is_tp1_hit = false;
                let is_tp2_hit = false;
                let is_tp2_fail = false;
                let entryPrice: number | undefined = undefined;

                // Always load TP hit status from database first (database is source of truth)
                // This ensures that when swing is deleted and re-added, we use the correct TP hit status
                // Also check if order is from current day before adding to session
                try {
                    if (this.supabaseService.isDatabaseConnected()) {
                        const client = this.supabaseService.getClient();
                        if (client) {
                            // Get current day boundaries
                            const { start: dayStart, end: dayEnd } = this.getCurrentDayIST();

                            const { data } = await client
                                .from('trade_orders')
                                .select(
                                    'trading_symbol, is_tp1_hit, is_tp2_hit, is_tp2_fail, price, order_entry_time, created_at',
                                )
                                .eq('order_id', event.orderId)
                                .single();
                            if (data) {
                                // Check if order is from current day
                                if (!this.isOrderFromCurrentDay(data, dayStart, dayEnd)) {
                                    // Order is not from current day, remove session if exists and return
                                    this.removeSession(event.orderId);
                                    return;
                                }

                                if (data.trading_symbol) {
                                    tradingSymbol = data.trading_symbol;
                                }
                                // Load TP hit status from database (database is source of truth)
                                // This ensures deleted and re-added swings get correct status
                                is_tp1_hit = data.is_tp1_hit === true;
                                is_tp2_hit = data.is_tp2_hit === true;
                                is_tp2_fail = data.is_tp2_fail === true;
                                // Load entry price for LIMIT order execution check
                                if (
                                    data.price !== null &&
                                    data.price !== undefined
                                ) {
                                    entryPrice = Number(data.price);
                                }
                            } else {
                                // Order not found, remove session if exists
                                this.removeSession(event.orderId);
                                return;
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
                        is_tp2_fail = existingSession.is_tp2_fail;
                        entryPrice = existingSession.entryPrice;
                    } else {
                        // No existing session and DB query failed, don't add session
                        return;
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
                    is_tp2_fail: is_tp2_fail,
                    entryPrice: entryPrice,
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
        const is_tp2_fail = session.is_tp2_fail;

        this.activeSessions.set(session.orderId, {
            ...session,
            is_tp1_hit: is_tp1_hit,
            is_tp2_hit: is_tp2_hit,
            is_tp2_fail: is_tp2_fail,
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
            // 2. TP1 hit but TP2 not hit and TP2 not failed and S2 enabled (for Swing 2 comparison)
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

                // If TP1 hit, only include if S2 is enabled and TP2 not hit yet and TP2 not failed
                // TP2 comparison runs only when: is_tp2_hit === false AND is_tp2_fail === false
                if (
                    session.is_tp1_hit &&
                    session.is_s2 &&
                    session.s2_sp_data !== null &&
                    session.s2_sp_data !== undefined &&
                    !session.is_tp2_hit &&
                    !session.is_tp2_fail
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
            // TP2 comparison runs only when: is_tp2_hit === false AND is_tp2_fail === false
            if (
                session.is_s2 &&
                session.s2_sp_data !== null &&
                session.s2_sp_data !== undefined &&
                session.is_tp1_hit &&
                !session.is_tp2_hit &&
                !session.is_tp2_fail
            ) {
                // FIRST: Check if order's own security price equals entry price
                // This means the STOP_LOSS order placed after TP1 has been executed
                if (
                    session.entryPrice !== null &&
                    session.entryPrice !== undefined
                ) {
                    // Get order's own security live price
                    const orderSecurityKey = `${session.exchangeSegment}:${session.securityId}`;
                    const orderSecurityPrice =
                        this.orderSecurityPrices.get(orderSecurityKey) || null;

                    if (orderSecurityPrice !== null) {
                        // Check if order's own security price matches entry price
                        const isEntryPriceMatch = this.isPriceMatch(
                            orderSecurityPrice,
                            session.entryPrice,
                            session.previousPrice,
                        );

                        if (isEntryPriceMatch) {
                            // Entry price reached - STOP_LOSS order executed
                            await this.handleEntryPriceReached(
                                session,
                                orderSecurityPrice,
                            );
                            session.is_tp2_fail = true; // Stop TP2 comparison (set is_tp2_fail, not is_tp2_hit)
                            this.logger.log(
                                `COMPARISON STOPPED ENTRY PRICE: Order ${session.orderId} - Entry price reached (${orderSecurityPrice}), STOP_LOSS order executed, TP2 comparison stopped`,
                            );
                            return; // Stop all comparisons
                        }
                    }
                }

                // SECOND: Check TP2 (S2 swing) price match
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
     * Flow:
     * 1. IMMEDIATELY place SELL order via Dhan API (await for success)
     * 2. If order placement succeeds, update database (mark TP1 as hit)
     * 3. Emit WebSocket events
     * 4. Send notifications
     * 5. Continue processing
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

            // Log TP1 hit detection
            const logMessage = `TP1 HIT ============ Order: ${session.orderId}, Spot Price: ${spotPrice}, Order Security Price: ${orderSecurityPrice !== null ? orderSecurityPrice : 'N/A'}, S1 Swing: ${session.s1_sp_data}, Time: ${timestampStr}`;
            this.logger.log(logMessage);

            // Fetch order data once at the beginning (needed for both order placement and notifications)
            let orderData: {
                user_id: string;
                trading_symbol?: string;
                exchange_segment?: string;
            } | null = null;
            if (this.supabaseService.isDatabaseConnected()) {
                const client = this.supabaseService.getClient();
                if (client) {
                    const { data, error } = await client
                        .from('trade_orders')
                        .select('user_id, trading_symbol, exchange_segment')
                        .eq('order_id', session.orderId)
                        .single();

                    if (error || !data) {
                        const errorMessage = `Failed to fetch order data: ${error?.message || 'Order not found'}`;
                        this.logger.error(
                            `Failed to fetch order data for ${session.orderId}: ${errorMessage}`,
                        );
                        // Try to send failure notification (if we can get user_id from session or other source)
                        await this.sendTP1FailureNotification(
                            null,
                            session.orderId,
                            session.tradingSymbol || 'N/A',
                            'STEP_PREPARATION',
                            errorMessage,
                            spotPrice,
                            session.s1_sp_data || 0,
                        );
                        return;
                    }

                    orderData = data;
                }
            }

            if (!orderData?.user_id) {
                const errorMessage = 'No user_id found in order data';
                this.logger.error(
                    `No user_id found for order ${session.orderId}, cannot proceed with TP1 processing`,
                );
                // Try to send failure notification
                await this.sendTP1FailureNotification(
                    null,
                    session.orderId,
                    session.tradingSymbol || 'N/A',
                    'STEP_PREPARATION',
                    errorMessage,
                    spotPrice,
                    session.s1_sp_data || 0,
                );
                return;
            }

            // ============================================
            // STEP 1: IMMEDIATELY place SELL order
            // ============================================
            let orderPlacementSuccess = false;
            let orderPlacementResult: {
                success: boolean;
                orderId?: string;
                exchangeOrderId?: string;
                message: string;
            } | null = null;

            try {
                if (!this.ordersService) {
                    const errorMessage = 'OrdersService not available';
                    this.logger.error(
                        `OrdersService not available - cannot place TP1 SELL order for order ${session.orderId}`,
                    );
                    await this.sendTP1FailureNotification(
                        orderData.user_id,
                        session.orderId,
                        orderData.trading_symbol ||
                            session.tradingSymbol ||
                            'N/A',
                        'STEP_1_ORDER_PLACEMENT',
                        errorMessage,
                        spotPrice,
                        session.s1_sp_data || 0,
                    );
                    return;
                }

                // IMMEDIATELY place SELL order - await for result
                this.logger.log(
                    `🚀 Placing TP1 SELL order immediately for order ${session.orderId}...`,
                );

                orderPlacementResult =
                    await this.ordersService.placeTP1SellOrder(
                        orderData.user_id,
                        session.orderId,
                    );

                if (orderPlacementResult.success) {
                    orderPlacementSuccess = true;
                    this.logger.log(
                        `✅ TP1 SELL order placed successfully for order ${session.orderId}. Order ID: ${orderPlacementResult.orderId || 'N/A'}, Exchange Order ID: ${orderPlacementResult.exchangeOrderId || 'N/A'}`,
                    );
                } else {
                    const errorMessage =
                        orderPlacementResult.message || 'Unknown error';
                    this.logger.error(
                        `❌ Failed to place TP1 SELL order for order ${session.orderId}: ${errorMessage}`,
                    );
                    // Send failure notification
                    await this.sendTP1FailureNotification(
                        orderData.user_id,
                        session.orderId,
                        orderData.trading_symbol ||
                            session.tradingSymbol ||
                            'N/A',
                        'STEP_1_ORDER_PLACEMENT',
                        errorMessage,
                        spotPrice,
                        session.s1_sp_data || 0,
                    );
                    // Don't proceed if order placement failed
                    // Return early to prevent marking TP1 as hit
                    return;
                }
            } catch (orderError: any) {
                const errorMessage = orderError.message || 'Unknown exception';
                this.logger.error(
                    `❌ Exception placing TP1 SELL order for order ${session.orderId}: ${errorMessage}`,
                    orderError,
                );
                // Send failure notification
                await this.sendTP1FailureNotification(
                    orderData.user_id,
                    session.orderId,
                    orderData.trading_symbol || session.tradingSymbol || 'N/A',
                    'STEP_1_ORDER_PLACEMENT',
                    errorMessage,
                    spotPrice,
                    session.s1_sp_data || 0,
                );
                // Return early if exception occurred
                return;
            }

            // ============================================
            // STEP 2: Update database (only if order placement succeeded)
            // ============================================
            if (orderPlacementSuccess) {
                let updatedOrderData: any = null;
                try {
                    updatedOrderData = await this.updateTP1HitInDatabase(
                        session.orderId,
                        spotPrice,
                        orderSecurityPrice,
                        hitTimestamp,
                    );

                    // Update session
                    session.is_tp1_hit = true;
                    session.lastCheckedAt = hitTimestamp;
                } catch (dbError: any) {
                    const errorMessage =
                        dbError.message || 'Unknown database error';
                    this.logger.error(
                        `❌ Failed to update database for TP1 hit on order ${session.orderId}: ${errorMessage}`,
                        dbError,
                    );
                    // Send failure notification
                    await this.sendTP1FailureNotification(
                        orderData.user_id,
                        session.orderId,
                        orderData.trading_symbol ||
                            session.tradingSymbol ||
                            'N/A',
                        'STEP_2_DATABASE_UPDATE',
                        errorMessage,
                        spotPrice,
                        session.s1_sp_data || 0,
                    );
                    // Note: Order was placed successfully, but DB update failed
                    // This is a critical failure - order placed but not tracked
                    return;
                }

                // ============================================
                // STEP 3: Emit WebSocket events
                // ============================================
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
                    // Silent error handling
                    this.logger.debug(
                        `Failed to emit tp1-hit event: ${emitError.message}`,
                    );
                }

                // Emit order_update event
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
                    this.logger.debug(
                        `Failed to emit order_update event for TP1 hit: ${orderUpdateError.message}`,
                    );
                }

                // ============================================
                // STEP 4: Send notifications
                // ============================================
                try {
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
                                order_security_price: orderSecurityPrice,
                                timestamp: timestampStr,
                                sell_order_id:
                                    orderPlacementResult?.orderId || null,
                                sell_exchange_order_id:
                                    orderPlacementResult?.exchangeOrderId ||
                                    null,
                            },
                        },
                    );

                    this.logger.debug(
                        `Notification saved to database for TP1 hit on order ${session.orderId}`,
                    );

                    // Send Telegram notification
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
                        this.logger.debug(
                            `Failed to send Telegram notification for TP1 hit: ${telegramError.message}`,
                        );
                    }
                } catch (notificationError: any) {
                    this.logger.debug(
                        `Failed to save notification to database for TP1 hit: ${notificationError.message}`,
                    );
                }

                // ============================================
                // STEP 5: Place STOP-LOSS-LIMIT SELL order if S2 swing exists
                // ============================================
                // Check if S2 swing exists and place STOP_LOSS order for remaining quantity
                if (
                    session.s2_sp_data !== null &&
                    session.s2_sp_data !== undefined &&
                    orderPlacementResult?.success
                ) {
                    try {
                        this.logger.log(
                            `S2 swing detected for order ${session.orderId}. Placing STOP-LOSS-LIMIT SELL order for remaining quantity...`,
                        );

                        // Get TP1 sell quantity from order placement result
                        // We need to fetch it from database or calculate it
                        const client = this.supabaseService.getClient();
                        if (client) {
                            const { data: orderDetails } = await client
                                .from('trade_orders')
                                .select('quantity')
                                .eq('order_id', session.orderId)
                                .single();

                            if (orderDetails?.quantity) {
                                // Calculate TP1 sell quantity (same logic as in placeTP1SellOrder)
                                let tp1SellQuantity: number;
                                if (orderData.exchange_segment === 'NSE_FNO') {
                                    const originalQty = orderDetails.quantity;
                                    if (originalQty === 75) {
                                        tp1SellQuantity = 75;
                                    } else {
                                        const halfQty = Math.floor(
                                            originalQty / 2,
                                        );
                                        tp1SellQuantity =
                                            Math.floor(halfQty / 75) * 75;
                                        if (
                                            tp1SellQuantity === 0 &&
                                            originalQty >= 75
                                        ) {
                                            tp1SellQuantity = 75;
                                        }
                                    }
                                } else {
                                    tp1SellQuantity = Math.floor(
                                        orderDetails.quantity / 2,
                                    );
                                }

                                // Get LTP at TP1 moment (orderSecurityPrice is the current price of the order's security)
                                const ltpAtTP1 = orderSecurityPrice !== null ? orderSecurityPrice : spotPrice;

                                // Place STOP-LOSS order for remaining quantity
                                const stopLossOrderResult =
                                    await this.ordersService.placeTP1StopLossOrder(
                                        orderData.user_id,
                                        session.orderId,
                                        tp1SellQuantity,
                                        ltpAtTP1,
                                    );

                                if (stopLossOrderResult.success) {
                                    this.logger.log(
                                        `✅ TP1 STOP-LOSS SELL order placed successfully for order ${session.orderId}. Order ID: ${stopLossOrderResult.orderId || 'N/A'}, Exchange Order ID: ${stopLossOrderResult.exchangeOrderId || 'N/A'}`,
                                    );

                                    // Send success notification
                                    await this.sendTP1LimitOrderSuccessNotification(
                                        orderData.user_id,
                                        session.orderId,
                                        orderData.trading_symbol ||
                                            session.tradingSymbol ||
                                            'N/A',
                                        stopLossOrderResult.orderId || null,
                                        stopLossOrderResult.exchangeOrderId ||
                                            null,
                                        orderDetails.quantity - tp1SellQuantity,
                                    );
                                } else {
                                    this.logger.error(
                                        `❌ Failed to place TP1 STOP-LOSS SELL order for order ${session.orderId}: ${stopLossOrderResult.message}`,
                                    );

                                    // Send failure notification
                                    await this.sendTP1LimitOrderFailureNotification(
                                        orderData.user_id,
                                        session.orderId,
                                        orderData.trading_symbol ||
                                            session.tradingSymbol ||
                                            'N/A',
                                        stopLossOrderResult.message,
                                    );
                                }
                            }
                        }
                    } catch (stopLossOrderError: any) {
                        // Don't fail TP1 processing if STOP-LOSS order placement fails
                        this.logger.error(
                            `❌ Exception placing TP1 STOP-LOSS SELL order for order ${session.orderId}: ${stopLossOrderError.message}`,
                            stopLossOrderError,
                        );
                    }
                }

                // ============================================
                // STEP 6: Continue processing
                // ============================================
                this.logger.log(
                    `TP1 hit processing completed for order ${session.orderId}`,
                );
            }
        } catch (error: any) {
            const errorMessage = error.message || 'Unknown unexpected error';
            this.logger.error(
                `Unexpected error in handleTP1Hit for order ${session.orderId}: ${errorMessage}`,
                error,
            );
            // Try to send failure notification for unexpected errors
            // We may not have orderData at this point, so handle gracefully
            try {
                if (this.supabaseService.isDatabaseConnected()) {
                    const client = this.supabaseService.getClient();
                    if (client) {
                        const { data: orderData } = await client
                            .from('trade_orders')
                            .select('user_id, trading_symbol')
                            .eq('order_id', session.orderId)
                            .single();

                        if (orderData?.user_id) {
                            await this.sendTP1FailureNotification(
                                orderData.user_id,
                                session.orderId,
                                orderData.trading_symbol ||
                                    session.tradingSymbol ||
                                    'N/A',
                                'STEP_UNEXPECTED_ERROR',
                                errorMessage,
                                spotPrice,
                                session.s1_sp_data || 0,
                            );
                        }
                    }
                }
            } catch (notificationError: any) {
                // If we can't send notification, just log it
                this.logger.error(
                    `Failed to send failure notification for unexpected error: ${notificationError.message}`,
                );
            }
        }
    }

    /**
     * Send failure notification for TP1 processing
     * Sends both Telegram notification and saves to database
     */
    private async sendTP1FailureNotification(
        userId: string | null,
        orderId: string,
        tradingSymbol: string,
        failedStep: string,
        errorMessage: string,
        spotPrice: number,
        swingValue: number,
    ): Promise<void> {
        try {
            // If no userId provided, try to fetch it
            if (!userId) {
                if (this.supabaseService.isDatabaseConnected()) {
                    const client = this.supabaseService.getClient();
                    if (client) {
                        const { data: orderData } = await client
                            .from('trade_orders')
                            .select('user_id')
                            .eq('order_id', orderId)
                            .single();

                        if (orderData?.user_id) {
                            userId = orderData.user_id;
                        }
                    }
                }
            }

            if (!userId) {
                this.logger.warn(
                    `Cannot send TP1 failure notification - no user_id for order ${orderId}`,
                );
                return;
            }

            // Format step name for display
            const stepDisplayName = this.getStepDisplayName(failedStep);
            const timestamp = new Date().toISOString();

            // Prepare notification message
            const notificationMessage = `TP1 processing failed for ${tradingSymbol} at step: ${stepDisplayName}. Error: ${errorMessage}`;

            // Save notification to database
            try {
                await this.supabaseService.createNotification(userId, {
                    message: notificationMessage,
                    type: 'error',
                    title: 'TP1 Processing Failed',
                    metadata: {
                        source: 'tp_hit_failure',
                        tp_type: 'TP1',
                        order_id: orderId,
                        trading_symbol: tradingSymbol,
                        failed_step: failedStep,
                        step_display_name: stepDisplayName,
                        error_message: errorMessage,
                        spot_price: spotPrice,
                        swing_value: swingValue,
                        timestamp: timestamp,
                    },
                });

                this.logger.debug(
                    `Failure notification saved to database for TP1 processing failure on order ${orderId}`,
                );
            } catch (dbError: any) {
                this.logger.error(
                    `Failed to save failure notification to database: ${dbError.message}`,
                );
            }

            // Send Telegram notification
            try {
                const telegramMessage = this.formatTP1FailureTelegramMessage(
                    orderId,
                    tradingSymbol,
                    stepDisplayName,
                    errorMessage,
                    spotPrice,
                    swingValue,
                );

                await this.telegramNotificationService.sendCustomNotification(
                    userId,
                    'TP1 Processing Failed',
                    telegramMessage,
                );

                this.logger.debug(
                    `Telegram failure notification sent for TP1 processing failure on order ${orderId} to user ${userId}`,
                );
            } catch (telegramError: any) {
                this.logger.error(
                    `Failed to send Telegram failure notification: ${telegramError.message}`,
                );
            }
        } catch (error: any) {
            this.logger.error(
                `Exception in sendTP1FailureNotification: ${error.message}`,
                error,
            );
        }
    }

    /**
     * Send success notification for TP1 LIMIT order placement
     * Sends both Telegram notification and saves to database
     */
    private async sendTP1LimitOrderSuccessNotification(
        userId: string,
        orderId: string,
        tradingSymbol: string,
        limitOrderId: string | null,
        exchangeOrderId: string | null,
        remainingQuantity: number,
    ): Promise<void> {
        try {
            const timestamp = new Date().toISOString();
            const notificationMessage = `TP1 LIMIT SELL order placed successfully for ${tradingSymbol}. Remaining quantity: ${remainingQuantity}`;

            // Save notification to database
            try {
                await this.supabaseService.createNotification(userId, {
                    message: notificationMessage,
                    type: 'success',
                    title: 'TP1 LIMIT Order Placed',
                    metadata: {
                        source: 'tp1_limit_order',
                        order_id: orderId,
                        trading_symbol: tradingSymbol,
                        limit_order_id: limitOrderId,
                        exchange_order_id: exchangeOrderId,
                        remaining_quantity: remainingQuantity,
                        timestamp: timestamp,
                    },
                });

                this.logger.debug(
                    `Success notification saved to database for TP1 LIMIT order on order ${orderId}`,
                );
            } catch (dbError: any) {
                this.logger.error(
                    `Failed to save success notification to database: ${dbError.message}`,
                );
            }

            // Send Telegram notification
            try {
                const telegramMessage =
                    this.formatTP1LimitOrderSuccessTelegramMessage(
                        orderId,
                        tradingSymbol,
                        limitOrderId,
                        exchangeOrderId,
                        remainingQuantity,
                    );

                await this.telegramNotificationService.sendCustomNotification(
                    userId,
                    'TP1 LIMIT Order Placed',
                    telegramMessage,
                );

                this.logger.debug(
                    `Telegram success notification sent for TP1 LIMIT order on order ${orderId} to user ${userId}`,
                );
            } catch (telegramError: any) {
                this.logger.error(
                    `Failed to send Telegram success notification: ${telegramError.message}`,
                );
            }
        } catch (error: any) {
            this.logger.error(
                `Exception in sendTP1LimitOrderSuccessNotification: ${error.message}`,
                error,
            );
        }
    }

    /**
     * Send failure notification for TP1 LIMIT order placement
     * Sends both Telegram notification and saves to database
     */
    private async sendTP1LimitOrderFailureNotification(
        userId: string,
        orderId: string,
        tradingSymbol: string,
        errorMessage: string,
    ): Promise<void> {
        try {
            const timestamp = new Date().toISOString();
            const notificationMessage = `TP1 LIMIT SELL order failed for ${tradingSymbol}. Error: ${errorMessage}`;

            // Save notification to database
            try {
                await this.supabaseService.createNotification(userId, {
                    message: notificationMessage,
                    type: 'error',
                    title: 'TP1 LIMIT Order Failed',
                    metadata: {
                        source: 'tp1_limit_order_failure',
                        order_id: orderId,
                        trading_symbol: tradingSymbol,
                        error_message: errorMessage,
                        timestamp: timestamp,
                    },
                });

                this.logger.debug(
                    `Failure notification saved to database for TP1 LIMIT order on order ${orderId}`,
                );
            } catch (dbError: any) {
                this.logger.error(
                    `Failed to save failure notification to database: ${dbError.message}`,
                );
            }

            // Send Telegram notification
            try {
                const telegramMessage =
                    this.formatTP1LimitOrderFailureTelegramMessage(
                        orderId,
                        tradingSymbol,
                        errorMessage,
                    );

                await this.telegramNotificationService.sendCustomNotification(
                    userId,
                    'TP1 LIMIT Order Failed',
                    telegramMessage,
                );

                this.logger.debug(
                    `Telegram failure notification sent for TP1 LIMIT order on order ${orderId} to user ${userId}`,
                );
            } catch (telegramError: any) {
                this.logger.error(
                    `Failed to send Telegram failure notification: ${telegramError.message}`,
                );
            }
        } catch (error: any) {
            this.logger.error(
                `Exception in sendTP1LimitOrderFailureNotification: ${error.message}`,
                error,
            );
        }
    }

    /**
     * Format Telegram message for TP1 LIMIT order success
     */
    private formatTP1LimitOrderSuccessTelegramMessage(
        orderId: string,
        tradingSymbol: string,
        limitOrderId: string | null,
        exchangeOrderId: string | null,
        remainingQuantity: number,
    ): string {
        let message = `✅ <b>TP1 LIMIT Order Placed</b>\n\n`;
        message += `Order ID: ${orderId}\n`;
        message += `Symbol: ${tradingSymbol}\n`;
        message += `Remaining Quantity: ${remainingQuantity}\n`;
        if (limitOrderId) {
            message += `Limit Order ID: ${limitOrderId}\n`;
        }
        if (exchangeOrderId) {
            message += `Exchange Order ID: ${exchangeOrderId}\n`;
        }
        message += `\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

        return message;
    }

    /**
     * Format Telegram message for TP1 LIMIT order failure
     */
    private formatTP1LimitOrderFailureTelegramMessage(
        orderId: string,
        tradingSymbol: string,
        errorMessage: string,
    ): string {
        let message = `❌ <b>TP1 LIMIT Order Failed</b>\n\n`;
        message += `Order ID: ${orderId}\n`;
        message += `Symbol: ${tradingSymbol}\n`;
        message += `Error: ${errorMessage}\n`;
        message += `\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

        return message;
    }

    /**
     * Get display name for failed step
     */
    private getStepDisplayName(step: string): string {
        const stepNames: { [key: string]: string } = {
            STEP_PREPARATION: 'Preparation (Fetching Order Data)',
            STEP_1_ORDER_PLACEMENT: 'Step 1 (Placing SELL Order)',
            STEP_2_DATABASE_UPDATE: 'Step 2 (Updating Database)',
            STEP_3_WEBSOCKET_EVENTS: 'Step 3 (Sending WebSocket Events)',
            STEP_4_NOTIFICATIONS: 'Step 4 (Sending Notifications)',
            STEP_UNEXPECTED_ERROR: 'Unexpected Error',
        };

        return stepNames[step] || step;
    }

    /**
     * Format Telegram message for TP1 failure
     */
    private formatTP1FailureTelegramMessage(
        orderId: string,
        tradingSymbol: string,
        stepDisplayName: string,
        errorMessage: string,
        spotPrice: number,
        swingValue: number,
    ): string {
        let message = `❌ <b>TP1 Processing Failed</b>\n\n`;
        message += `Order ID: ${orderId}\n`;
        message += `Symbol: ${tradingSymbol}\n`;
        message += `Failed Step: ${stepDisplayName}\n`;
        message += `Error: ${errorMessage}\n\n`;
        message += `Details:\n`;
        message += `Swing Value: ₹${swingValue}\n`;
        message += `Spot Price: ₹${spotPrice}\n`;
        message += `\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

        return message;
    }

    /**
     * Handle TP2 hit
     * Flow:
     * 1. IMMEDIATELY cancel STOP_LOSS order (placed after TP1)
     * 2. IMMEDIATELY place MARKET SELL order for remaining quantity
     * 3. If both succeed, update database (mark TP2 as hit)
     * 4. Emit WebSocket events
     * 5. Send notifications
     * 6. Stop all comparisons
     */
    /**
     * Handle entry price reached event
     * This happens when the order's own security price equals entry price
     * (meaning the STOP_LOSS order placed after TP1 has been executed)
     * Stops TP2 comparison and sends notification
     */
    private async handleEntryPriceReached(
        session: ActiveOrderSession,
        orderSecurityPrice: number,
    ): Promise<void> {
        try {
            // Get current timestamp
            const hitTimestamp = new Date();
            const timestampStr = hitTimestamp.toISOString();

            // Log entry price reached detection
            const logMessage = `ENTRY PRICE REACHED ============ Order: ${session.orderId}, Order Security Price: ${orderSecurityPrice}, Entry Price: ${session.entryPrice}, Time: ${timestampStr}`;
            this.logger.log(logMessage);

            // Fetch order data from database
            let orderData: {
                user_id: string;
                trading_symbol?: string;
            } | null = null;

            if (this.supabaseService.isDatabaseConnected()) {
                const client = this.supabaseService.getClient();
                if (client) {
                    const { data, error } = await client
                        .from('trade_orders')
                        .select('user_id, trading_symbol')
                        .eq('order_id', session.orderId)
                        .single();

                    if (error || !data) {
                        this.logger.error(
                            `Failed to fetch order data for ${session.orderId}: ${error?.message || 'Order not found'}`,
                        );
                        return;
                    }

                    orderData = data;
                }
            }

            if (!orderData?.user_id) {
                this.logger.error(
                    `No user_id found for order ${session.orderId}, cannot send notification`,
                );
                return;
            }

            // ============================================
            // STEP 1: Update database (set is_tp2_fail = true)
            // ============================================
            let orderDataForUpdate: any = null;
            try {
                if (this.supabaseService.isDatabaseConnected()) {
                    const client = this.supabaseService.getClient();
                    if (client) {
                        // Update order - set is_tp2_fail = true to stop TP2 comparison
                        const { data: updatedData, error: updateError } =
                            await client
                                .from('trade_orders')
                                .update({
                                    is_tp2_fail: true, // Stop TP2 comparison
                                    updated_at: timestampStr,
                                })
                                .eq('order_id', session.orderId)
                                .select()
                                .single();

                        if (updateError) {
                            this.logger.error(
                                `Failed to update order for entry price reached: ${updateError.message}`,
                            );
                        } else {
                            orderDataForUpdate = updatedData;
                            this.logger.log(
                                `Order ${session.orderId} updated: is_tp2_fail set to true, TP2 comparison stopped`,
                            );
                        }
                    }
                }
            } catch (dbError: any) {
                this.logger.error(
                    `Exception updating database for entry price reached: ${dbError.message}`,
                );
            }

            // ============================================
            // STEP 2: Emit WebSocket events
            // ============================================
            try {
                const tradingSymbol = session.tradingSymbol || 'N/A';
                const formattedMessage = `Entry price reached for ${tradingSymbol} at price ₹${orderSecurityPrice}. LIMIT order executed.`;

                this.marketGateway.server.emit('entry-price-reached', {
                    orderId: session.orderId,
                    orderSecurityPrice: orderSecurityPrice,
                    entryPrice: session.entryPrice,
                    tradingSymbol: tradingSymbol,
                    message: formattedMessage,
                    timestamp: timestampStr,
                });

                this.logger.debug(
                    `Emitted entry-price-reached event for order ${session.orderId}`,
                );
            } catch (emitError: any) {
                this.logger.debug(
                    `Failed to emit entry-price-reached event: ${emitError.message}`,
                );
            }

            // Emit order_update event
            try {
                if (orderDataForUpdate) {
                    const formattedOrder =
                        this.formatOrderFromDatabase(orderDataForUpdate);
                    this.marketGateway.server.emit('order_update', {
                        type: 'order_update',
                        orderId: session.orderId,
                        order: formattedOrder,
                        timestamp: timestampStr,
                    });
                    this.logger.debug(
                        `Emitted order_update event for entry price reached on order ${session.orderId}`,
                    );
                }
            } catch (orderUpdateError: any) {
                this.logger.debug(
                    `Failed to emit order_update event for entry price reached: ${orderUpdateError.message}`,
                );
            }

            // ============================================
            // STEP 3: Send notifications
            // ============================================
            try {
                const tradingSymbol =
                    orderData.trading_symbol || session.tradingSymbol || 'N/A';
                const notificationMessage = `Entry price reached for ${tradingSymbol} at price ₹${orderSecurityPrice}. LIMIT order executed. TP2 comparison stopped.`;

                // Save notification to database
                await this.supabaseService.createNotification(
                    orderData.user_id,
                    {
                        message: notificationMessage,
                        type: 'success',
                        title: 'Entry Price Reached',
                        metadata: {
                            source: 'entry_price_reached',
                            order_id: session.orderId,
                            trading_symbol: tradingSymbol,
                            order_security_price: orderSecurityPrice,
                            entry_price: session.entryPrice,
                            timestamp: timestampStr,
                        },
                    },
                );

                this.logger.debug(
                    `Notification saved to database for entry price reached on order ${session.orderId}`,
                );

                // Send Telegram notification
                try {
                    const telegramMessage =
                        this.formatEntryPriceReachedTelegramMessage(
                            session.orderId,
                            tradingSymbol,
                            orderSecurityPrice,
                            session.entryPrice,
                        );

                    await this.telegramNotificationService.sendCustomNotification(
                        orderData.user_id,
                        'Entry Price Reached',
                        telegramMessage,
                    );

                    this.logger.debug(
                        `Telegram notification sent for entry price reached on order ${session.orderId} to user ${orderData.user_id}`,
                    );
                } catch (telegramError: any) {
                    this.logger.debug(
                        `Failed to send Telegram notification for entry price reached: ${telegramError.message}`,
                    );
                }
            } catch (notificationError: any) {
                this.logger.debug(
                    `Failed to save notification to database for entry price reached: ${notificationError.message}`,
                );
            }

            this.logger.log(
                `Entry price reached processing completed for order ${session.orderId}. TP2 comparison stopped.`,
            );
        } catch (error: any) {
            const errorMessage = error.message || 'Unknown unexpected error';
            this.logger.error(
                `Unexpected error in handleEntryPriceReached for order ${session.orderId}: ${errorMessage}`,
                error,
            );
        }
    }

    /**
     * Format Telegram message for entry price reached
     */
    private formatEntryPriceReachedTelegramMessage(
        orderId: string,
        tradingSymbol: string,
        orderSecurityPrice: number,
        entryPrice: number | undefined,
    ): string {
        let message = `✅ <b>Entry Price Reached</b>\n\n`;
        message += `Order ID: ${orderId}\n`;
        message += `Symbol: ${tradingSymbol}\n`;
        message += `Order Security Price: ₹${orderSecurityPrice}\n`;
        if (entryPrice !== null && entryPrice !== undefined) {
            message += `Entry Price: ₹${entryPrice}\n`;
        }
        message += `\nLIMIT order executed. TP2 comparison stopped.\n`;
        message += `\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

        return message;
    }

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

            // Log TP2 hit detection
            const logMessage = `TP2 HIT ============ Order: ${session.orderId}, Spot Price: ${spotPrice}, Order Security Price: ${orderSecurityPrice !== null ? orderSecurityPrice : 'N/A'}, S2 Swing: ${session.s2_sp_data}, Time: ${timestampStr}`;
            this.logger.log(logMessage);

            // Fetch order data once at the beginning
            let orderData: {
                user_id: string;
                trading_symbol?: string;
                exchange_segment?: string;
                securityid?: string;
            } | null = null;
            if (this.supabaseService.isDatabaseConnected()) {
                const client = this.supabaseService.getClient();
                if (client) {
                    const { data, error } = await client
                        .from('trade_orders')
                        .select(
                            'user_id, trading_symbol, exchange_segment, securityid',
                        )
                        .eq('order_id', session.orderId)
                        .single();

                    if (error || !data) {
                        const errorMessage = `Failed to fetch order data: ${error?.message || 'Order not found'}`;
                        this.logger.error(
                            `Failed to fetch order data for ${session.orderId}: ${errorMessage}`,
                        );
                        await this.sendTP2FailureNotification(
                            null,
                            session.orderId,
                            session.tradingSymbol || 'N/A',
                            'STEP_PREPARATION',
                            errorMessage,
                            spotPrice,
                            session.s2_sp_data || 0,
                        );
                        return;
                    }

                    orderData = data;
                }
            }

            if (!orderData?.user_id) {
                const errorMessage = 'No user_id found in order data';
                this.logger.error(
                    `No user_id found for order ${session.orderId}, cannot proceed with TP2 processing`,
                );
                await this.sendTP2FailureNotification(
                    null,
                    session.orderId,
                    session.tradingSymbol || 'N/A',
                    'STEP_PREPARATION',
                    errorMessage,
                    spotPrice,
                    session.s2_sp_data || 0,
                );
                return;
            }

            // ============================================
            // STEP 1: Find and cancel STOP_LOSS order
            // ============================================
            let limitOrderCancelSuccess = false;
            let limitOrderId: string | null = null;

            try {
                if (!this.ordersService) {
                    const errorMessage = 'OrdersService not available';
                    this.logger.error(
                        `OrdersService not available - cannot cancel STOP_LOSS order for order ${session.orderId}`,
                    );
                    await this.sendTP2FailureNotification(
                        orderData.user_id,
                        session.orderId,
                        orderData.trading_symbol ||
                            session.tradingSymbol ||
                            'N/A',
                        'STEP_1_CANCEL_LIMIT_ORDER',
                        errorMessage,
                        spotPrice,
                        session.s2_sp_data || 0,
                    );
                    return;
                }

                // Find STOP_LOSS order ID
                this.logger.log(
                    `🔍 Finding STOP_LOSS order ID for order ${session.orderId}...`,
                );

                const findLimitOrderResult =
                    await this.ordersService.findLimitOrderId(
                        orderData.user_id,
                        session.orderId,
                        String(orderData.securityid || session.securityId),
                    );

                if (
                    !findLimitOrderResult.success ||
                    !findLimitOrderResult.limitOrderId
                ) {
                    const errorMessage =
                        findLimitOrderResult.message ||
                        'STOP_LOSS order ID not found';
                    this.logger.error(
                        `Failed to find STOP_LOSS order ID: ${errorMessage}`,
                    );
                    await this.sendTP2FailureNotification(
                        orderData.user_id,
                        session.orderId,
                        orderData.trading_symbol ||
                            session.tradingSymbol ||
                            'N/A',
                        'STEP_1_CANCEL_LIMIT_ORDER',
                        errorMessage,
                        spotPrice,
                        session.s2_sp_data || 0,
                    );
                    return;
                }

                limitOrderId = findLimitOrderResult.limitOrderId;
                this.logger.log(`✅ Found STOP_LOSS order ID: ${limitOrderId}`);

                // Cancel STOP_LOSS order
                this.logger.log(`🚫 Cancelling STOP_LOSS order ${limitOrderId}...`);

                const cancelResult = await this.ordersService.cancelOrder(
                    orderData.user_id,
                    limitOrderId,
                );

                if (cancelResult.success) {
                    limitOrderCancelSuccess = true;
                    this.logger.log(
                        `✅ STOP_LOSS order ${limitOrderId} cancelled successfully`,
                    );
                } else {
                    const errorMessage =
                        cancelResult.message || 'Unknown error';
                    this.logger.error(
                        `❌ Failed to cancel STOP_LOSS order ${limitOrderId}: ${errorMessage}`,
                    );
                    await this.sendTP2FailureNotification(
                        orderData.user_id,
                        session.orderId,
                        orderData.trading_symbol ||
                            session.tradingSymbol ||
                            'N/A',
                        'STEP_1_CANCEL_LIMIT_ORDER',
                        errorMessage,
                        spotPrice,
                        session.s2_sp_data || 0,
                    );
                    return;
                }
            } catch (cancelError: any) {
                const errorMessage = cancelError.message || 'Unknown exception';
                this.logger.error(
                    `❌ Exception cancelling STOP_LOSS order: ${errorMessage}`,
                    cancelError,
                );
                await this.sendTP2FailureNotification(
                    orderData.user_id,
                    session.orderId,
                    orderData.trading_symbol || session.tradingSymbol || 'N/A',
                    'STEP_1_CANCEL_LIMIT_ORDER',
                    errorMessage,
                    spotPrice,
                    session.s2_sp_data || 0,
                );
                return;
            }

            // ============================================
            // STEP 2: Place MARKET SELL order for remaining quantity
            // ============================================
            let tp2OrderPlacementSuccess = false;
            let tp2OrderPlacementResult: {
                success: boolean;
                orderId?: string;
                exchangeOrderId?: string;
                message: string;
            } | null = null;

            try {
                // IMMEDIATELY place MARKET SELL order - await for result
                this.logger.log(
                    `🚀 Placing TP2 MARKET SELL order immediately for order ${session.orderId}...`,
                );

                tp2OrderPlacementResult =
                    await this.ordersService.placeTP2SellOrder(
                        orderData.user_id,
                        session.orderId,
                    );

                if (tp2OrderPlacementResult.success) {
                    tp2OrderPlacementSuccess = true;
                    this.logger.log(
                        `✅ TP2 MARKET SELL order placed successfully for order ${session.orderId}. Order ID: ${tp2OrderPlacementResult.orderId || 'N/A'}, Exchange Order ID: ${tp2OrderPlacementResult.exchangeOrderId || 'N/A'}`,
                    );
                } else {
                    const errorMessage =
                        tp2OrderPlacementResult.message || 'Unknown error';
                    this.logger.error(
                        `❌ Failed to place TP2 MARKET SELL order for order ${session.orderId}: ${errorMessage}`,
                    );
                    // Send failure notification
                    await this.sendTP2FailureNotification(
                        orderData.user_id,
                        session.orderId,
                        orderData.trading_symbol ||
                            session.tradingSymbol ||
                            'N/A',
                        'STEP_2_PLACE_MARKET_ORDER',
                        errorMessage,
                        spotPrice,
                        session.s2_sp_data || 0,
                    );
                    // Don't proceed if order placement failed
                    return;
                }
            } catch (orderError: any) {
                const errorMessage = orderError.message || 'Unknown exception';
                this.logger.error(
                    `❌ Exception placing TP2 MARKET SELL order for order ${session.orderId}: ${errorMessage}`,
                    orderError,
                );
                // Send failure notification
                await this.sendTP2FailureNotification(
                    orderData.user_id,
                    session.orderId,
                    orderData.trading_symbol || session.tradingSymbol || 'N/A',
                    'STEP_2_PLACE_MARKET_ORDER',
                    errorMessage,
                    spotPrice,
                    session.s2_sp_data || 0,
                );
                return;
            }

            // ============================================
            // STEP 3: Update database (only if both steps succeeded)
            // ============================================
            if (limitOrderCancelSuccess && tp2OrderPlacementSuccess) {
                let updatedOrderData: any = null;
                try {
                    updatedOrderData = await this.updateTP2HitInDatabase(
                        session.orderId,
                        spotPrice,
                        orderSecurityPrice,
                        hitTimestamp,
                    );

                    // Update session
                    session.is_tp2_hit = true;
                    session.lastCheckedAt = hitTimestamp;
                } catch (dbError: any) {
                    const errorMessage =
                        dbError.message || 'Unknown database error';
                    this.logger.error(
                        `❌ Failed to update database for TP2 hit on order ${session.orderId}: ${errorMessage}`,
                        dbError,
                    );
                    // Send failure notification
                    await this.sendTP2FailureNotification(
                        orderData.user_id,
                        session.orderId,
                        orderData.trading_symbol ||
                            session.tradingSymbol ||
                            'N/A',
                        'STEP_3_DATABASE_UPDATE',
                        errorMessage,
                        spotPrice,
                        session.s2_sp_data || 0,
                    );
                    // Note: Orders were placed/cancelled but DB update failed
                    return;
                }

                // ============================================
                // STEP 4: Emit WebSocket events
                // ============================================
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
                    this.logger.debug(
                        `Failed to emit tp2-hit event: ${emitError.message}`,
                    );
                }

                // Emit order_update event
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
                    this.logger.debug(
                        `Failed to emit order_update event for TP2 hit: ${orderUpdateError.message}`,
                    );
                }

                // ============================================
                // STEP 5: Send notifications
                // ============================================
                try {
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
                                order_security_price: orderSecurityPrice,
                                timestamp: timestampStr,
                                cancelled_limit_order_id: limitOrderId || null,
                                tp2_order_id:
                                    tp2OrderPlacementResult?.orderId || null,
                                tp2_exchange_order_id:
                                    tp2OrderPlacementResult?.exchangeOrderId ||
                                    null,
                            },
                        },
                    );

                    this.logger.debug(
                        `Notification saved to database for TP2 hit on order ${session.orderId}`,
                    );

                    // Send Telegram notification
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
                        this.logger.debug(
                            `Failed to send Telegram notification for TP2 hit: ${telegramError.message}`,
                        );
                    }
                } catch (notificationError: any) {
                    this.logger.debug(
                        `Failed to save notification to database for TP2 hit: ${notificationError.message}`,
                    );
                }

                // ============================================
                // STEP 6: Stop all comparisons
                // ============================================
                this.logger.log(
                    `TP2 hit processing completed for order ${session.orderId}. All comparisons stopped.`,
                );
            }
        } catch (error: any) {
            const errorMessage = error.message || 'Unknown unexpected error';
            this.logger.error(
                `Unexpected error in handleTP2Hit for order ${session.orderId}: ${errorMessage}`,
                error,
            );
            // Try to send failure notification for unexpected errors
            try {
                if (this.supabaseService.isDatabaseConnected()) {
                    const client = this.supabaseService.getClient();
                    if (client) {
                        const { data: orderData } = await client
                            .from('trade_orders')
                            .select('user_id, trading_symbol')
                            .eq('order_id', session.orderId)
                            .single();

                        if (orderData?.user_id) {
                            await this.sendTP2FailureNotification(
                                orderData.user_id,
                                session.orderId,
                                orderData.trading_symbol ||
                                    session.tradingSymbol ||
                                    'N/A',
                                'STEP_UNEXPECTED_ERROR',
                                errorMessage,
                                spotPrice,
                                session.s2_sp_data || 0,
                            );
                        }
                    }
                }
            } catch (notificationError: any) {
                this.logger.error(
                    `Failed to send failure notification for unexpected error: ${notificationError.message}`,
                );
            }
        }
    }

    /**
     * Send failure notification for TP2 processing
     * Sends both Telegram notification and saves to database
     */
    private async sendTP2FailureNotification(
        userId: string | null,
        orderId: string,
        tradingSymbol: string,
        failedStep: string,
        errorMessage: string,
        spotPrice: number,
        swingValue: number,
    ): Promise<void> {
        try {
            // If no userId provided, try to fetch it
            if (!userId) {
                if (this.supabaseService.isDatabaseConnected()) {
                    const client = this.supabaseService.getClient();
                    if (client) {
                        const { data: orderData } = await client
                            .from('trade_orders')
                            .select('user_id')
                            .eq('order_id', orderId)
                            .single();

                        if (orderData?.user_id) {
                            userId = orderData.user_id;
                        }
                    }
                }
            }

            if (!userId) {
                this.logger.warn(
                    `Cannot send TP2 failure notification - no user_id for order ${orderId}`,
                );
                return;
            }

            // Format step name for display
            const stepDisplayName = this.getTP2StepDisplayName(failedStep);
            const timestamp = new Date().toISOString();

            // Prepare notification message
            const notificationMessage = `TP2 processing failed for ${tradingSymbol} at step: ${stepDisplayName}. Error: ${errorMessage}`;

            // Save notification to database
            try {
                await this.supabaseService.createNotification(userId, {
                    message: notificationMessage,
                    type: 'error',
                    title: 'TP2 Processing Failed',
                    metadata: {
                        source: 'tp2_hit_failure',
                        tp_type: 'TP2',
                        order_id: orderId,
                        trading_symbol: tradingSymbol,
                        failed_step: failedStep,
                        step_display_name: stepDisplayName,
                        error_message: errorMessage,
                        spot_price: spotPrice,
                        swing_value: swingValue,
                        timestamp: timestamp,
                    },
                });

                this.logger.debug(
                    `Failure notification saved to database for TP2 processing failure on order ${orderId}`,
                );
            } catch (dbError: any) {
                this.logger.error(
                    `Failed to save failure notification to database: ${dbError.message}`,
                );
            }

            // Send Telegram notification
            try {
                const telegramMessage = this.formatTP2FailureTelegramMessage(
                    orderId,
                    tradingSymbol,
                    stepDisplayName,
                    errorMessage,
                    spotPrice,
                    swingValue,
                );

                await this.telegramNotificationService.sendCustomNotification(
                    userId,
                    'TP2 Processing Failed',
                    telegramMessage,
                );

                this.logger.debug(
                    `Telegram failure notification sent for TP2 processing failure on order ${orderId} to user ${userId}`,
                );
            } catch (telegramError: any) {
                this.logger.error(
                    `Failed to send Telegram failure notification: ${telegramError.message}`,
                );
            }
        } catch (error: any) {
            this.logger.error(
                `Exception in sendTP2FailureNotification: ${error.message}`,
                error,
            );
        }
    }

    /**
     * Get display name for failed TP2 step
     */
    private getTP2StepDisplayName(step: string): string {
        const stepNames: { [key: string]: string } = {
            STEP_PREPARATION: 'Preparation (Fetching Order Data)',
            STEP_1_CANCEL_LIMIT_ORDER: 'Step 1 (Cancelling LIMIT Order)',
            STEP_2_PLACE_MARKET_ORDER: 'Step 2 (Placing MARKET SELL Order)',
            STEP_3_DATABASE_UPDATE: 'Step 3 (Updating Database)',
            STEP_4_WEBSOCKET_EVENTS: 'Step 4 (Sending WebSocket Events)',
            STEP_5_NOTIFICATIONS: 'Step 5 (Sending Notifications)',
            STEP_UNEXPECTED_ERROR: 'Unexpected Error',
        };

        return stepNames[step] || step;
    }

    /**
     * Format Telegram message for TP2 failure
     */
    private formatTP2FailureTelegramMessage(
        orderId: string,
        tradingSymbol: string,
        stepDisplayName: string,
        errorMessage: string,
        spotPrice: number,
        swingValue: number,
    ): string {
        let message = `❌ <b>TP2 Processing Failed</b>\n\n`;
        message += `Order ID: ${orderId}\n`;
        message += `Symbol: ${tradingSymbol}\n`;
        message += `Failed Step: ${stepDisplayName}\n`;
        message += `Error: ${errorMessage}\n\n`;
        message += `Details:\n`;
        message += `Swing Value: ₹${swingValue}\n`;
        message += `Spot Price: ₹${spotPrice}\n`;
        message += `\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

        return message;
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
