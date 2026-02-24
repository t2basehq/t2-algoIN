/**
 * Orders Polling Service
 * Polls DhanHQ API every 1 second to detect order changes
 * Emits WebSocket events when orders are created, updated, or status changes
 */

import {
    Injectable,
    Logger,
    OnModuleInit,
    OnModuleDestroy,
    Inject,
    forwardRef,
} from '@nestjs/common';
import { OrdersService } from './orders.service.js';
import { SupabaseService } from './supabase.service.js';
import { MarketGateway } from '../websocket/market.gateway.js';
import { TelegramNotificationService } from './telegram-notification.service.js';
import { config } from '../config/config.js';
import { logger } from '../utils/logger.js';

// Type-only import to avoid circular dependency at module load time
type HealthServiceType = import('./health.service.js').HealthService;

/**
 * Order snapshot for comparison
 */
interface OrderSnapshot {
    orderId: string;
    orderStatus: string;
    filledQuantity?: number;
    cancelledQuantity?: number;
    averagePrice?: number;
    [key: string]: any;
}

/**
 * Order change detection result
 */
interface OrderChange {
    type: 'new' | 'status_change' | 'filled' | 'cancelled' | 'updated';
    orderId: string;
    previous?: OrderSnapshot;
    current: OrderSnapshot;
}

/**
 * Cached credentials for a user
 */
interface CachedCredentials {
    accessToken: string;
    clientId: string;
    cachedAt: number;
    expiresAt: number;
}

@Injectable()
export class OrdersPollingService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(OrdersPollingService.name);

    // Polling interval in milliseconds (1 second)
    private readonly POLLING_INTERVAL_MS = 1000;

    // Cache of last known orders: userId -> Map<orderId, OrderSnapshot>
    private lastOrdersCache = new Map<string, Map<string, OrderSnapshot>>();

    // Polling timer
    private pollingTimer: NodeJS.Timeout | null = null;

    // Flag to control polling
    private isPolling = false;

    // Track active user IDs to poll for
    private activeUserIds = new Set<string>();
    
    // Disconnect timers for user debouncing
    private disconnectTimers = new Map<string, NodeJS.Timeout>();

    // Credential cache: userId -> CachedCredentials
    // Cache TTL: 1 hour (credentials rarely change)
    private credentialCache = new Map<string, CachedCredentials>();
    private readonly CREDENTIAL_CACHE_TTL = 3600000; // 1 hour in milliseconds

    // Market hours configuration (IST)
    private readonly MARKET_OPEN_TIME = { hour: 9, minute: 15 }; // 9:15 AM IST
    private readonly MARKET_CLOSE_TIME = { hour: 15, minute: 30 }; // 3:30 PM IST
    private readonly MARKET_TIMEZONE = 'Asia/Kolkata';

    // Track last skip log time to avoid log spam
    private lastSkipLogTime = 0;

    private healthService: HealthServiceType | null = null;

    constructor(
        private readonly ordersService: OrdersService,
        private readonly supabaseService: SupabaseService,
        @Inject(forwardRef(() => MarketGateway))
        private readonly marketGateway: MarketGateway,
        private readonly telegramNotificationService: TelegramNotificationService,
    ) {}

    /**
     * Set HealthService (called after initialization to avoid circular dependency)
     */
    setHealthService(service: HealthServiceType | null): void {
        this.healthService = service;
    }

    async onModuleInit() {
        this.logger.log('OrdersPollingService initialized');
        // Don't start polling automatically - wait for user to connect
    }

    async onModuleDestroy() {
        this.stopPolling();
        // Clear credential cache on destroy
        this.credentialCache.clear();
        this.logger.log('OrdersPollingService destroyed');
    }

    /**
     * Start polling for a specific user
     */
    startPollingForUser(userId: string): void {
        if (!userId) {
            this.logger.warn('Cannot start polling: userId is required');
            return;
        }

        // Cancel any pending disconnect timer for this user if they instantly reconnected
        const pendingTimer = this.disconnectTimers.get(userId);
        if (pendingTimer) {
            clearTimeout(pendingTimer);
            this.disconnectTimers.delete(userId);
            this.logger.debug(`Cancelled pending disconnect for user: ${userId} (Quick reconnect)`);
        }

        this.activeUserIds.add(userId);
        this.logger.debug(`Started polling for user: ${userId}`);

        if (!this.isPolling) {
            this.startPolling();
        }
    }

    /**
     * Stop polling for a specific user
     */
    stopPollingForUser(userId: string): void {
        this.logger.debug(`Initiated stop polling sequence for user: ${userId}`);

        // Set a 5-second debounce timer before actually stopping and clearing cache
        const timer = setTimeout(() => {
            this.activeUserIds.delete(userId);
            this.logger.debug(`Stopped polling for user: ${userId}`);

            // Clear credential cache for this user when stopping polling
            this.invalidateCredentialsCache(userId);

            // If no active users, stop polling loop but keep service available
            // The service will still send heartbeats to indicate it's idle (not down)
            if (this.activeUserIds.size === 0) {
                this.stopPolling();
                // Send one final heartbeat to indicate service is idle (not down)
                if (this.healthService) {
                    this.healthService.updateWorkerHeartbeat('ordersPolling', null);
                }
            }
            
            this.disconnectTimers.delete(userId);
        }, 5000); // 5 seconds debounce
        
        this.disconnectTimers.set(userId, timer);
    }

    /**
     * Invalidate credentials cache for a user
     * Called when credentials might have changed (auth errors, updates, etc.)
     */
    invalidateCredentialsCache(userId: string): void {
        if (this.credentialCache.has(userId)) {
            this.credentialCache.delete(userId);
            this.logger.debug(
                `Invalidated credential cache for user: ${userId}`,
            );
        }
    }

    /**
     * Check if market is currently open
     * Market is open Monday-Friday, 9:15 AM - 3:30 PM IST
     */
    private isMarketOpen(): boolean {
        const now = new Date();
        const istTime = new Date(
            now.toLocaleString('en-US', { timeZone: this.MARKET_TIMEZONE }),
        );

        // Check if it's a weekday (Monday = 1, Friday = 5)
        const dayOfWeek = istTime.getDay();
        const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;

        if (!isWeekday) {
            return false; // Market is closed on weekends
        }

        // Check if current time is within market hours
        const currentHour = istTime.getHours();
        const currentMinute = istTime.getMinutes();

        // Market opens at 9:15 AM
        const isAfterOpen =
            currentHour > this.MARKET_OPEN_TIME.hour ||
            (currentHour === this.MARKET_OPEN_TIME.hour &&
                currentMinute >= this.MARKET_OPEN_TIME.minute);

        // Market closes at 3:30 PM
        const isBeforeClose =
            currentHour < this.MARKET_CLOSE_TIME.hour ||
            (currentHour === this.MARKET_CLOSE_TIME.hour &&
                currentMinute < this.MARKET_CLOSE_TIME.minute);

        return isAfterOpen && isBeforeClose;
    }

    /**
     * Get cached credentials for a user
     * Fetches from database only if not cached or cache expired
     */
    private async getCachedCredentials(userId: string): Promise<{
        accessToken: string;
        clientId: string;
    } | null> {
        const now = Date.now();
        const cached = this.credentialCache.get(userId);

        // Return cached credentials if valid
        if (cached && now < cached.expiresAt) {
            return {
                accessToken: cached.accessToken,
                clientId: cached.clientId,
            };
        }

        // Cache expired or doesn't exist - fetch from database
        try {
            const profile = await this.supabaseService.getProfile(userId);

            if (
                !profile ||
                !profile.dhan_access_token ||
                !profile.dhan_client_id
            ) {
                // No credentials available - clear cache if exists
                if (cached) {
                    this.credentialCache.delete(userId);
                }
                return null;
            }

            // Cache the credentials
            const expiresAt = now + this.CREDENTIAL_CACHE_TTL;
            this.credentialCache.set(userId, {
                accessToken: profile.dhan_access_token,
                clientId: profile.dhan_client_id,
                cachedAt: now,
                expiresAt,
            });

            this.logger.debug(
                `Cached credentials for user: ${userId} (expires at ${new Date(expiresAt).toISOString()})`,
            );

            return {
                accessToken: profile.dhan_access_token,
                clientId: profile.dhan_client_id,
            };
        } catch (error: any) {
            this.logger.error(
                `Error fetching credentials for user ${userId}: ${error.message}`,
            );
            return null;
        }
    }

    /**
     * Start the polling loop
     */
    private startPolling(): void {
        if (this.isPolling) {
            return;
        }

        this.isPolling = true;
        this.logger.debug('Starting orders polling loop...');

        // Start polling immediately, then continue at interval
        this.pollOrders();

        this.pollingTimer = setInterval(() => {
            this.pollOrders();
        }, this.POLLING_INTERVAL_MS);
    }

    /**
     * Stop the polling loop
     */
    private stopPolling(): void {
        this.isPolling = false;
        this.logger.debug('Orders polling loop is now idle');
    }

    /**
     * Poll orders from DhanHQ API for all active users
     */
    private async pollOrders(): Promise<void> {
        const cycleStartTime = Date.now();

        if (this.activeUserIds.size === 0) {
            // No active users - send heartbeat to indicate service is available but idle
            // This helps health service distinguish between 'idle' (no users) and 'down' (service unavailable)
            if (this.healthService) {
                this.healthService.updateWorkerHeartbeat('ordersPolling', null);
            }
            return;
        }

        // Check if market is open
        const isMarketOpen = this.isMarketOpen();

        // If market is closed, skip polling entirely
        if (!isMarketOpen) {
            // Log only once per minute to avoid log spam
            const now = Date.now();
            if (now - this.lastSkipLogTime > 60000) {
                // Log once per minute
                this.logger.debug('Market is closed - skipping polling');
                this.lastSkipLogTime = now;
            }
            return;
        }

        // Poll for each active user
        const pollPromises = Array.from(this.activeUserIds).map((userId) =>
            this.pollOrdersForUser(userId).catch((error) => {
                this.logger.error(
                    `Error polling orders for user ${userId}: ${error.message}`,
                );
            }),
        );

        await Promise.allSettled(pollPromises);

        // Send heartbeat
        const cycleMs = Date.now() - cycleStartTime;
        if (this.healthService) {
            this.healthService.updateWorkerHeartbeat('ordersPolling', cycleMs);
        }
    }

    /**
     * Poll orders for a specific user
     */
    private async pollOrdersForUser(userId: string): Promise<void> {
        try {
            // Get cached credentials (fetches from DB only if not cached or expired)
            const credentials = await this.getCachedCredentials(userId);

            if (!credentials) {
                // User doesn't have credentials, skip polling for this user
                return;
            }

            // Fetch orders from DhanHQ API using cached token
            const apiUrl = `${config.dhan.baseUrl}/v2/orders`;
            const response = await fetch(apiUrl, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'access-token': credentials.accessToken,
                },
            });

            if (!response.ok) {
                // Check if it's an authentication error (401/403)
                if (response.status === 401 || response.status === 403) {
                    // Invalid token - invalidate cache and log
                    this.invalidateCredentialsCache(userId);
                    this.logger.warn(
                        `Authentication error for user ${userId} (${response.status}). Credential cache invalidated. Will refresh on next poll.`,
                    );
                    return;
                }

                // Other errors - log but don't invalidate cache
                const errorText = await response.text();
                this.logger.error(
                    `DhanHQ API error for user ${userId}: ${response.status} - ${errorText}`,
                );
                return;
            }

            const ordersData: any = await response.json();

            // Handle different response formats
            let orders: any[] = [];
            if (Array.isArray(ordersData)) {
                orders = ordersData;
            } else if (ordersData?.data && Array.isArray(ordersData.data)) {
                orders = ordersData.data;
            } else if (ordersData?.orders && Array.isArray(ordersData.orders)) {
                orders = ordersData.orders;
            } else {
                this.logger.warn(
                    `Unexpected orders response format for user ${userId}:`,
                    ordersData,
                );
                orders = [];
            }

            // Get last known orders for this user
            const lastOrders =
                this.lastOrdersCache.get(userId) ||
                new Map<string, OrderSnapshot>();

            // Create current orders map
            const currentOrders = new Map<string, OrderSnapshot>();

            // Filter only BUY orders (same as syncOrdersFromDhan)
            const buyOrders = orders.filter(
                (order) =>
                    order.transactionType === 'BUY' ||
                    order.transaction_type === 'BUY',
            );

            // Process each BUY order and detect changes
            const changes: OrderChange[] = [];

            for (const order of buyOrders) {
                const orderId =
                    order.orderId ||
                    order.order_id ||
                    order.exchangeOrderId ||
                    order.exchange_order_id ||
                    '';

                if (!orderId) {
                    continue;
                }

                // Create snapshot of current order with all fields mapped to frontend format
                const currentSnapshot: OrderSnapshot = {
                    orderId,
                    orderStatus:
                        order.orderStatus ||
                        order.order_status ||
                        order.status ||
                        'UNKNOWN',
                    orderType: order.orderType || order.order_type,
                    exchangeOrderId:
                        order.exchangeOrderId || order.exchange_order_id,
                    exchangeSegment:
                        order.exchangeSegment || order.exchange_segment,
                    productType: order.productType || order.product_type,
                    securityId:
                        order.securityId ||
                        order.security_id ||
                        order.securityid,
                    symbol:
                        order.symbol ||
                        order.tradingSymbol ||
                        order.trading_symbol ||
                        order.tradingsymbol ||
                        'N/A',
                    tradingsymbol:
                        order.tradingSymbol ||
                        order.trading_symbol ||
                        order.tradingsymbol ||
                        order.symbol,
                    tradingSymbol:
                        order.tradingSymbol ||
                        order.trading_symbol ||
                        order.tradingsymbol ||
                        order.symbol,
                    transactionType:
                        order.transactionType ||
                        order.transaction_type ||
                        'BUY',
                    quantity: order.quantity || 0,
                    disclosedQuantity:
                        order.disclosedQuantity || order.disclosed_quantity,
                    price: order.price || null,
                    triggerPrice: order.triggerPrice || order.trigger_price,
                    validity: order.validity,
                    variety: order.variety,
                    exchange: order.exchange,
                    orderDateTime: order.orderDateTime || order.order_date_time,
                    orderEntryTime:
                        order.orderEntryTime || order.order_entry_time,
                    orderModifyTime:
                        order.orderModifyTime || order.order_modify_time,
                    orderCancelTime:
                        order.orderCancelTime || order.order_cancel_time,
                    filledQuantity:
                        order.filledQuantity ||
                        order.filled_quantity ||
                        order.filled_qty ||
                        0,
                    pendingQuantity:
                        order.pendingQuantity || order.pending_quantity,
                    cancelledQuantity:
                        order.cancelledQuantity ||
                        order.cancelled_quantity ||
                        order.cancelled_qty ||
                        0,
                    averagePrice:
                        order.averagePrice ||
                        order.average_price ||
                        order.avg_trading_price ||
                        null,
                    message: order.message,
                    // Include any other fields
                    ...Object.keys(order).reduce((acc, key) => {
                        const mappedKeys = [
                            'orderId',
                            'order_id',
                            'orderStatus',
                            'order_status',
                            'status',
                            'orderType',
                            'order_type',
                            'exchangeOrderId',
                            'exchange_order_id',
                            'exchangeSegment',
                            'exchange_segment',
                            'productType',
                            'product_type',
                            'securityId',
                            'security_id',
                            'securityid',
                            'symbol',
                            'tradingSymbol',
                            'trading_symbol',
                            'tradingsymbol',
                            'transactionType',
                            'transaction_type',
                            'quantity',
                            'disclosedQuantity',
                            'disclosed_quantity',
                            'price',
                            'triggerPrice',
                            'trigger_price',
                            'validity',
                            'variety',
                            'exchange',
                            'orderDateTime',
                            'order_date_time',
                            'orderEntryTime',
                            'order_entry_time',
                            'orderModifyTime',
                            'order_modify_time',
                            'orderCancelTime',
                            'order_cancel_time',
                            'filledQuantity',
                            'filled_quantity',
                            'filled_qty',
                            'pendingQuantity',
                            'pending_quantity',
                            'cancelledQuantity',
                            'cancelled_quantity',
                            'cancelled_qty',
                            'averagePrice',
                            'average_price',
                            'avg_trading_price',
                            'message',
                        ];
                        if (!mappedKeys.includes(key)) {
                            acc[key] = order[key];
                        }
                        return acc;
                    }, {} as any),
                };

                currentOrders.set(orderId, currentSnapshot);

                // Compare with last known order
                const lastSnapshot = lastOrders.get(orderId);

                if (!lastSnapshot) {
                    // New order detected
                    changes.push({
                        type: 'new',
                        orderId,
                        current: currentSnapshot,
                    });
                } else {
                    // Check for changes
                    const statusChanged =
                        lastSnapshot.orderStatus !==
                        currentSnapshot.orderStatus;
                    const filledChanged =
                        lastSnapshot.filledQuantity !==
                        currentSnapshot.filledQuantity;
                    const cancelledChanged =
                        lastSnapshot.cancelledQuantity !==
                        currentSnapshot.cancelledQuantity;
                    const priceChanged =
                        lastSnapshot.averagePrice !==
                        currentSnapshot.averagePrice;

                    if (
                        statusChanged ||
                        filledChanged ||
                        cancelledChanged ||
                        priceChanged
                    ) {
                        // Determine change type
                        let changeType: OrderChange['type'] = 'updated';

                        if (statusChanged) {
                            if (
                                currentSnapshot.orderStatus === 'FILLED' ||
                                currentSnapshot.orderStatus === 'COMPLETE'
                            ) {
                                changeType = 'filled';
                            } else if (
                                currentSnapshot.orderStatus === 'CANCELLED' ||
                                currentSnapshot.orderStatus === 'REJECTED'
                            ) {
                                changeType = 'cancelled';
                            } else {
                                changeType = 'status_change';
                            }
                        } else if (
                            filledChanged &&
                            currentSnapshot.filledQuantity > 0
                        ) {
                            changeType = 'filled';
                        } else if (
                            cancelledChanged &&
                            currentSnapshot.cancelledQuantity > 0
                        ) {
                            changeType = 'cancelled';
                        }

                        changes.push({
                            type: changeType,
                            orderId,
                            previous: lastSnapshot,
                            current: currentSnapshot,
                        });
                    }
                }
            }

            // Check for orders that were removed (cancelled or filled and no longer in response)
            // Note: Dhan API might still return filled/cancelled orders, so we check status
            for (const [orderId, lastSnapshot] of lastOrders.entries()) {
                if (!currentOrders.has(orderId)) {
                    // Order no longer in response - might be fully filled or cancelled
                    // We'll treat this as a status change if status wasn't already terminal
                    const isTerminalStatus =
                        lastSnapshot.orderStatus === 'FILLED' ||
                        lastSnapshot.orderStatus === 'COMPLETE' ||
                        lastSnapshot.orderStatus === 'CANCELLED' ||
                        lastSnapshot.orderStatus === 'REJECTED';

                    if (!isTerminalStatus) {
                        changes.push({
                            type: 'status_change',
                            orderId,
                            previous: lastSnapshot,
                            current: {
                                ...lastSnapshot,
                                orderStatus: 'UNKNOWN', // Status unknown since order not in response
                            },
                        });
                    }
                }
            }

            // Update cache
            this.lastOrdersCache.set(userId, currentOrders);

            // Process changes: save to DB and emit WebSocket events
            if (changes.length > 0) {
                this.logger.log(
                    `Detected ${changes.length} order change(s) for user ${userId}`,
                );
                await this.processOrderChanges(userId, changes);
            }
        } catch (error: any) {
            this.logger.error(
                `Error polling orders for user ${userId}: ${error.message}`,
                error.stack,
            );
        }
    }

    /**
     * Process order changes: save to DB and emit WebSocket events
     */
    private async processOrderChanges(
        userId: string,
        changes: OrderChange[],
    ): Promise<void> {
        for (const change of changes) {
            try {
                // Save/update order in database
                await this.saveOrderToDatabase(userId, change.current);

                // Emit WebSocket event
                const eventName =
                    change.type === 'new' ? 'new_order' : 'order_update';

                const eventPayload = {
                    type: change.type,
                    orderId: change.orderId,
                    order: change.current,
                    previous: change.previous,
                    timestamp: new Date().toISOString(),
                };

                // Emit to all connected clients (or filter by userId if needed)
                this.marketGateway.server.emit(eventName, eventPayload);

                this.logger.debug(
                    `Emitted ${eventName} event for order ${change.orderId}`,
                );

                // Send Telegram notification for order events
                try {
                    await this.telegramNotificationService.sendOrderEventNotification(
                        userId,
                        change.type,
                        {
                            orderId: change.orderId,
                            tradingSymbol:
                                change.current.tradingSymbol ||
                                change.current.trading_symbol ||
                                change.current.symbol,
                            orderStatus: change.current.orderStatus,
                            quantity: change.current.quantity,
                            filledQuantity: change.current.filledQuantity,
                            averagePrice: change.current.averagePrice,
                        },
                    );
                } catch (telegramError: any) {
                    // Silent error handling - don't fail order processing if Telegram fails
                    this.logger.debug(
                        `Failed to send Telegram notification for order ${change.orderId}: ${telegramError.message}`,
                    );
                }

                // Save notification to notifications table after sending Telegram notification
                try {
                    const tradingSymbol =
                        change.current.tradingSymbol ||
                        change.current.trading_symbol ||
                        change.current.symbol ||
                        'N/A';

                    let notificationTitle = '';
                    let notificationMessage = '';
                    let notificationType:
                        | 'info'
                        | 'success'
                        | 'warning'
                        | 'error' = 'info';

                    switch (change.type) {
                        case 'new':
                            notificationTitle = 'New Order Created';
                            notificationMessage = `New order created. Order ID: ${change.orderId}, Symbol: ${tradingSymbol}`;
                            if (change.current.quantity) {
                                notificationMessage += `, Quantity: ${change.current.quantity}`;
                            }
                            notificationType = 'success';
                            break;

                        case 'status_change':
                            notificationTitle = 'Order Status Changed';
                            notificationMessage = `Order status changed. Order ID: ${change.orderId}, Symbol: ${tradingSymbol}`;
                            if (change.current.orderStatus) {
                                notificationMessage += `, Status: ${change.current.orderStatus}`;
                            }
                            notificationType = 'info';
                            break;

                        case 'filled':
                            notificationTitle = 'Order Filled';
                            notificationMessage = `Order filled. Order ID: ${change.orderId}, Symbol: ${tradingSymbol}`;
                            if (change.current.filledQuantity) {
                                notificationMessage += `, Filled Qty: ${change.current.filledQuantity}`;
                            }
                            if (change.current.averagePrice) {
                                notificationMessage += `, Avg Price: ₹${change.current.averagePrice}`;
                            }
                            notificationType = 'success';
                            break;

                        case 'cancelled':
                            notificationTitle = 'Order Cancelled';
                            notificationMessage = `Order cancelled. Order ID: ${change.orderId}, Symbol: ${tradingSymbol}`;
                            notificationType = 'warning';
                            break;

                        case 'updated':
                            notificationTitle = 'Order Updated';
                            notificationMessage = `Order updated. Order ID: ${change.orderId}, Symbol: ${tradingSymbol}`;
                            if (change.current.orderStatus) {
                                notificationMessage += `, Status: ${change.current.orderStatus}`;
                            }
                            notificationType = 'info';
                            break;
                    }

                    await this.supabaseService.createNotification(userId, {
                        message: notificationMessage,
                        type: notificationType,
                        title: notificationTitle,
                        metadata: {
                            source: 'order_event',
                            action: change.type,
                            order_id: change.orderId,
                            trading_symbol: tradingSymbol,
                            order_status: change.current.orderStatus,
                            quantity: change.current.quantity,
                            filled_quantity: change.current.filledQuantity,
                            average_price: change.current.averagePrice,
                            timestamp: new Date().toISOString(),
                        },
                    });

                    this.logger.debug(
                        `Notification saved to database for order ${change.orderId} (${change.type})`,
                    );
                } catch (notificationError: any) {
                    // Silent error handling - don't fail order processing if notification save fails
                    this.logger.debug(
                        `Failed to save notification to database for order ${change.orderId}: ${notificationError.message}`,
                    );
                }
            } catch (error: any) {
                this.logger.error(
                    `Error processing order change for ${change.orderId}: ${error.message}`,
                );
            }
        }
    }

    /**
     * Helper function to compare existing order with new order data
     * Returns only the fields that have changed
     */
    private getChangedFields(
        existingOrder: any | null,
        newOrderData: any,
    ): any {
        if (!existingOrder) {
            // No existing order, return all new data
            return newOrderData;
        }

        const changedFields: any = {};

        // Compare each field and only include if changed
        if (
            newOrderData.transaction_type !== undefined &&
            newOrderData.transaction_type !== existingOrder.transaction_type
        ) {
            changedFields.transaction_type = newOrderData.transaction_type;
        }

        if (
            newOrderData.order_status !== undefined &&
            newOrderData.order_status !== existingOrder.order_status
        ) {
            changedFields.order_status = newOrderData.order_status;
        }

        if (
            newOrderData.exchange_segment !== undefined &&
            newOrderData.exchange_segment !== existingOrder.exchange_segment
        ) {
            changedFields.exchange_segment = newOrderData.exchange_segment;
        }

        if (
            newOrderData.order_type !== undefined &&
            newOrderData.order_type !== existingOrder.order_type
        ) {
            changedFields.order_type = newOrderData.order_type;
        }

        if (
            newOrderData.trading_symbol !== undefined &&
            newOrderData.trading_symbol !== existingOrder.trading_symbol
        ) {
            changedFields.trading_symbol = newOrderData.trading_symbol;
        }

        if (
            newOrderData.securityid !== undefined &&
            newOrderData.securityid !== existingOrder.securityid
        ) {
            changedFields.securityid = newOrderData.securityid;
        }

        // Compare numeric fields (handle null/undefined cases)
        const existingQuantity = existingOrder.quantity ?? 0;
        const newQuantity = newOrderData.quantity ?? 0;
        if (newQuantity !== existingQuantity) {
            changedFields.quantity = newQuantity;
        }

        const existingPrice = existingOrder.price ?? null;
        const newPrice = newOrderData.price ?? null;
        if (newPrice !== existingPrice) {
            changedFields.price = newPrice;
        }

        const existingFilledQty = existingOrder.filled_qty ?? 0;
        const newFilledQty = newOrderData.filled_qty ?? 0;
        if (newFilledQty !== existingFilledQty) {
            changedFields.filled_qty = newFilledQty;
        }

        const existingAvgPrice = existingOrder.avg_trading_price ?? null;
        const newAvgPrice = newOrderData.avg_trading_price ?? null;
        if (newAvgPrice !== existingAvgPrice) {
            changedFields.avg_trading_price = newAvgPrice;
        }

        return changedFields;
    }

    /**
     * Save or update order in database
     */
    private async saveOrderToDatabase(
        userId: string,
        orderSnapshot: OrderSnapshot,
    ): Promise<void> {
        try {
            const client = this.supabaseService.getClient();
            if (!client) {
                throw new Error('Database client not available');
            }

            const orderId = orderSnapshot.orderId;

            // Map order snapshot to database fields
            const newOrderData: any = {
                order_id: orderId,
                user_id: userId,
                transaction_type:
                    orderSnapshot.transactionType ||
                    orderSnapshot.transaction_type ||
                    'BUY',
                order_status: orderSnapshot.orderStatus,
                exchange_segment:
                    orderSnapshot.exchangeSegment ||
                    orderSnapshot.exchange_segment ||
                    null,
                order_type:
                    orderSnapshot.orderType || orderSnapshot.order_type || null,
                trading_symbol:
                    orderSnapshot.tradingSymbol ||
                    orderSnapshot.trading_symbol ||
                    orderSnapshot.symbol ||
                    null,
                securityid:
                    orderSnapshot.securityId ||
                    orderSnapshot.security_id ||
                    orderSnapshot.securityid ||
                    null,
                quantity: orderSnapshot.quantity || 0,
                price: orderSnapshot.price || null,
                filled_qty: orderSnapshot.filledQuantity || 0,
                avg_trading_price: orderSnapshot.averagePrice || null,
            };

            // Check if order exists - fetch full order to compare
            const { data: existingOrderData } = await client
                .from('trade_orders')
                .select('*')
                .eq('order_id', orderId)
                .single();

            if (existingOrderData) {
                // Order exists - get only changed fields
                const changedFields = this.getChangedFields(
                    existingOrderData,
                    newOrderData,
                );

                // Only update if there are changes
                if (Object.keys(changedFields).length > 0) {
                    // Remove order_id from changedFields as it's used in the WHERE clause
                    const { order_id, ...updateFields } = changedFields;

                    // Ensure user_id is included in updates (in case it was missing before)
                    if (!updateFields.user_id) {
                        updateFields.user_id = userId;
                    }

                    const { error: updateError } = await client
                        .from('trade_orders')
                        .update(updateFields)
                        .eq('order_id', orderId);

                    if (updateError) {
                        throw new Error(
                            `Failed to update order: ${updateError.message}`,
                        );
                    }

                    this.logger.debug(
                        `Updated order ${orderId} with changed fields: ${Object.keys(updateFields).join(', ')}`,
                    );
                } else {
                    this.logger.debug(
                        `Order ${orderId} exists but no changes detected, skipping update`,
                    );
                }
            } else {
                // Insert new order
                const { error: insertError } = await client
                    .from('trade_orders')
                    .insert(newOrderData);

                if (insertError) {
                    throw new Error(
                        `Failed to insert order: ${insertError.message}`,
                    );
                }

                this.logger.debug(`Inserted new order: ${orderId}`);
            }
        } catch (error: any) {
            this.logger.error(
                `Error saving order to database: ${error.message}`,
            );
            throw error;
        }
    }

    /**
     * Get current polling status
     */
    getPollingStatus(): {
        isPolling: boolean;
        activeUsers: string[];
        cachedOrdersCount: number;
    } {
        let totalCachedOrders = 0;
        for (const orders of this.lastOrdersCache.values()) {
            totalCachedOrders += orders.size;
        }

        return {
            isPolling: this.isPolling,
            activeUsers: Array.from(this.activeUserIds),
            cachedOrdersCount: totalCachedOrders,
        };
    }

    /**
     * Get count of active users being polled
     * Used for health status - if 0, worker should be 'idle' not 'down'
     */
    getActiveUsersCount(): number {
        return this.activeUserIds.size;
    }
}
