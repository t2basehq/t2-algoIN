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

    constructor(
        private readonly ordersService: OrdersService,
        private readonly supabaseService: SupabaseService,
        @Inject(forwardRef(() => MarketGateway))
        private readonly marketGateway: MarketGateway,
        private readonly telegramNotificationService: TelegramNotificationService,
    ) {}

    async onModuleInit() {
        this.logger.log('OrdersPollingService initialized');
        // Don't start polling automatically - wait for user to connect
    }

    async onModuleDestroy() {
        this.stopPolling();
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

        this.activeUserIds.add(userId);
        this.logger.log(`Started polling for user: ${userId}`);

        if (!this.isPolling) {
            this.startPolling();
        }
    }

    /**
     * Stop polling for a specific user
     */
    stopPollingForUser(userId: string): void {
        this.activeUserIds.delete(userId);
        this.logger.log(`Stopped polling for user: ${userId}`);

        // If no active users, stop polling
        if (this.activeUserIds.size === 0) {
            this.stopPolling();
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
        this.logger.log('Starting orders polling loop...');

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
        if (this.pollingTimer) {
            clearInterval(this.pollingTimer);
            this.pollingTimer = null;
        }
        this.isPolling = false;
        this.logger.log('Stopped orders polling loop');
    }

    /**
     * Poll orders from DhanHQ API for all active users
     */
    private async pollOrders(): Promise<void> {
        if (this.activeUserIds.size === 0) {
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
    }

    /**
     * Poll orders for a specific user
     */
    private async pollOrdersForUser(userId: string): Promise<void> {
        try {
            // Get user's profile to retrieve access token
            const profile = await this.supabaseService.getProfile(userId);

            if (!profile || !profile.dhan_access_token) {
                // User doesn't have credentials, skip polling for this user
                return;
            }

            const accessToken = profile.dhan_access_token;

            // Fetch orders from DhanHQ API
            const apiUrl = `${config.dhan.baseUrl}/v2/orders`;
            const response = await fetch(apiUrl, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'access-token': accessToken,
                },
            });

            if (!response.ok) {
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
                        order.exchangeOrderId ||
                        order.exchange_order_id,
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
                        order.transactionType || order.transaction_type || 'BUY',
                    quantity: order.quantity || 0,
                    disclosedQuantity:
                        order.disclosedQuantity || order.disclosed_quantity,
                    price: order.price || null,
                    triggerPrice: order.triggerPrice || order.trigger_price,
                    validity: order.validity,
                    variety: order.variety,
                    exchange: order.exchange,
                    orderDateTime: order.orderDateTime || order.order_date_time,
                    orderEntryTime: order.orderEntryTime || order.order_entry_time,
                    orderModifyTime: order.orderModifyTime || order.order_modify_time,
                    orderCancelTime: order.orderCancelTime || order.order_cancel_time,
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
                        lastSnapshot.orderStatus !== currentSnapshot.orderStatus;
                    const filledChanged =
                        lastSnapshot.filledQuantity !==
                        currentSnapshot.filledQuantity;
                    const cancelledChanged =
                        lastSnapshot.cancelledQuantity !==
                        currentSnapshot.cancelledQuantity;
                    const priceChanged =
                        lastSnapshot.averagePrice !==
                        currentSnapshot.averagePrice;

                    if (statusChanged || filledChanged || cancelledChanged || priceChanged) {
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
                        } else if (filledChanged && currentSnapshot.filledQuantity > 0) {
                            changeType = 'filled';
                        } else if (cancelledChanged && currentSnapshot.cancelledQuantity > 0) {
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
            } catch (error: any) {
                this.logger.error(
                    `Error processing order change for ${change.orderId}: ${error.message}`,
                );
            }
        }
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
            const orderData: any = {
                order_id: orderId,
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

            // Check if order exists
            const { data: existingOrder } = await client
                .from('trade_orders')
                .select('order_id')
                .eq('order_id', orderId)
                .single();

            if (existingOrder) {
                // Update existing order
                const { error: updateError } = await client
                    .from('trade_orders')
                    .update(orderData)
                    .eq('order_id', orderId);

                if (updateError) {
                    throw new Error(
                        `Failed to update order: ${updateError.message}`,
                    );
                }
            } else {
                // Insert new order
                const { error: insertError } = await client
                    .from('trade_orders')
                    .insert(orderData);

                if (insertError) {
                    throw new Error(
                        `Failed to insert order: ${insertError.message}`,
                    );
                }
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
}

