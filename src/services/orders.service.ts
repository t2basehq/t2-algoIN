/**
 * Orders Service - Business logic for order operations
 */

import {
    Injectable,
    HttpException,
    HttpStatus,
    Inject,
    forwardRef,
    Optional,
} from '@nestjs/common';
import { SupabaseService } from './supabase.service.js';
import { SwingEventsService } from './swing-events.service.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/config.js';

export interface OrdersSummary {
    totalOrders: number;
    orders: Array<{
        orderId: string;
        orderStatus: string;
        orderType?: string;
        exchangeOrderId?: string;
        exchangeSegment?: string;
        productType?: string;
        securityId?: string;
        symbol: string;
        tradingsymbol?: string;
        tradingSymbol?: string;
        transactionType?: string;
        quantity: number;
        disclosedQuantity?: number;
        price?: number;
        triggerPrice?: number;
        validity?: string;
        variety?: string;
        exchange?: string;
        orderDateTime?: string;
        orderEntryTime?: string;
        orderModifyTime?: string;
        orderCancelTime?: string;
        filledQuantity?: number;
        pendingQuantity?: number;
        cancelledQuantity?: number;
        averagePrice?: number;
        message?: string;
        // Additional fields from API
        [key: string]: any;
    }>;
}

interface TradeOrder {
    id: string;
    order_id: string;
    transaction_type: string;
    order_status: string;
    exchange_segment?: string;
    order_type?: string;
    trading_symbol?: string;
    securityid?: string;
    quantity?: number;
    price?: number;
    filled_qty?: number;
    avg_trading_price?: number;
    s1_sp_data?: number;
    s2_sp_data?: number;
    is_s2?: boolean;
    [key: string]: any;
}

@Injectable()
export class OrdersService {
    private marketFeedWorkerService: any = null;

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly swingEventsService: SwingEventsService,
    ) {}

    /**
     * Set MarketFeedWorkerService (called after initialization to avoid circular dependency)
     */
    setMarketFeedWorkerService(service: any): void {
        this.marketFeedWorkerService = service;
    }

    /**
     * Fetch orders from trade_orders database table
     * Only returns orders created today (current day)
     */
    async getOrders(): Promise<OrdersSummary> {
        logger.info(
            'Fetching orders from trade_orders table for current day...',
        );

        if (!this.supabaseService.isDatabaseConnected()) {
            logger.error('Database not connected');
            throw new HttpException(
                'Database not connected. Please check Supabase configuration.',
                HttpStatus.SERVICE_UNAVAILABLE,
            );
        }

        try {
            const client = this.supabaseService.getClient();
            if (!client) {
                throw new HttpException(
                    'Database client not available',
                    HttpStatus.SERVICE_UNAVAILABLE,
                );
            }

            // Get current date boundaries (start and end of today in UTC)
            const now = new Date();
            const startOfDay = new Date(
                Date.UTC(
                    now.getUTCFullYear(),
                    now.getUTCMonth(),
                    now.getUTCDate(),
                    0,
                    0,
                    0,
                    0,
                ),
            );
            const endOfDay = new Date(
                Date.UTC(
                    now.getUTCFullYear(),
                    now.getUTCMonth(),
                    now.getUTCDate(),
                    23,
                    59,
                    59,
                    999,
                ),
            );

            logger.info(
                `Filtering orders between ${startOfDay.toISOString()} and ${endOfDay.toISOString()}`,
            );

            // Fetch orders from trade_orders table, filtering for BUY orders created today
            // Sort by created_at descending to show latest orders first
            const { data, error } = await client
                .from('trade_orders')
                .select('*')
                .eq('transaction_type', 'BUY')
                .gte('created_at', startOfDay.toISOString())
                .lte('created_at', endOfDay.toISOString())
                .order('created_at', { ascending: false });

            if (error) {
                const errorMessage = error.message || String(error);

                // Check for HTML response (Cloudflare error, wrong URL, etc.)
                if (
                    errorMessage.includes('<html>') ||
                    errorMessage.includes('500 Internal Server Error')
                ) {
                    logger.error(
                        'Database error: Received HTML response (Cloudflare error)',
                    );
                    logger.error('This usually means:');
                    logger.error(
                        '1. SUPABASE_URL is incorrect or pointing to wrong endpoint',
                    );
                    logger.error('2. Supabase project is paused or deleted');
                    logger.error('3. Network connectivity issue');
                    logger.error(
                        `Current URL: ${config.supabase.url?.substring(0, 50)}...`,
                    );
                    throw new HttpException(
                        'Database connection error: Invalid Supabase URL or project unreachable. Please check SUPABASE_URL environment variable.',
                        HttpStatus.BAD_GATEWAY,
                    );
                }

                logger.error(`Database error fetching orders: ${errorMessage}`);
                throw new HttpException(
                    `Database error: ${errorMessage}`,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            const tradeOrders: TradeOrder[] = data || [];

            logger.info(
                `Fetched ${tradeOrders.length} BUY orders from trade_orders table for current day`,
            );

            // Format orders - map database fields to order interface
            const formattedOrders = tradeOrders.map((dbOrder) => {
                const tradingSymbol = dbOrder.trading_symbol || 'N/A';
                const orderId = dbOrder.order_id || '';
                const orderStatus = dbOrder.order_status || 'UNKNOWN';
                const quantity = dbOrder.quantity || 0;
                const price = dbOrder.price || 0;
                const filledQuantity = dbOrder.filled_qty || 0;
                const averagePrice = dbOrder.avg_trading_price || 0;

                // Check if order is actively being compared
                // Use optional chaining to safely access the service if available
                const comparingSwing =
                    this.marketFeedWorkerService?.getComparingSwing?.(
                        orderId,
                    ) ?? null;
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
                        dbOrder.s1_sp_data != null
                            ? Number(dbOrder.s1_sp_data)
                            : null,
                    s2_sp_data:
                        dbOrder.s2_sp_data != null
                            ? Number(dbOrder.s2_sp_data)
                            : null,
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
            });

            const summary = {
                totalOrders: tradeOrders.length,
                orders: formattedOrders,
            };

            logger.info(
                `Successfully fetched ${tradeOrders.length} BUY orders from database for current day`,
            );
            return summary;
        } catch (error: any) {
            if (error instanceof HttpException) {
                logger.error(`Orders fetch error: ${error.message}`);
                throw error;
            }

            logger.error(
                `Unexpected error fetching orders: ${error.message}`,
                error,
            );
            throw new HttpException(
                `Failed to fetch orders: ${error.message}`,
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * Update swing data for a specific order
     */
    async updateOrderSwingData(
        orderId: string,
        updateData: {
            s1_sp_data?: number | string;
            s2_sp_data?: number | string;
            is_s2?: boolean;
        },
    ): Promise<void> {
        logger.info(`Updating swing data for order ${orderId}:`, updateData);

        if (!this.supabaseService.isDatabaseConnected()) {
            logger.error('Database not connected');
            throw new HttpException(
                'Database not connected. Please check Supabase configuration.',
                HttpStatus.SERVICE_UNAVAILABLE,
            );
        }

        try {
            const client = this.supabaseService.getClient();
            if (!client) {
                throw new HttpException(
                    'Database client not available',
                    HttpStatus.SERVICE_UNAVAILABLE,
                );
            }

            // Prepare update object
            const updatePayload: any = {};
            if (
                updateData.s1_sp_data !== undefined &&
                updateData.s1_sp_data !== ''
            ) {
                // Convert string to number if needed
                const s1Value =
                    typeof updateData.s1_sp_data === 'string'
                        ? parseFloat(updateData.s1_sp_data)
                        : updateData.s1_sp_data;
                updatePayload.s1_sp_data = isNaN(s1Value) ? null : s1Value;
            }
            if (
                updateData.s2_sp_data !== undefined &&
                updateData.s2_sp_data !== ''
            ) {
                // Convert string to number if needed
                const s2Value =
                    typeof updateData.s2_sp_data === 'string'
                        ? parseFloat(updateData.s2_sp_data)
                        : updateData.s2_sp_data;
                updatePayload.s2_sp_data = isNaN(s2Value) ? null : s2Value;
            }
            if (updateData.is_s2 !== undefined) {
                updatePayload.is_s2 = updateData.is_s2;
            }

            // Update the order
            const { data, error } = await client
                .from('trade_orders')
                .update(updatePayload)
                .eq('order_id', orderId)
                .select();

            if (error) {
                logger.error(
                    `Database error updating order ${orderId}: ${error.message}`,
                );
                throw new HttpException(
                    `Database error: ${error.message}`,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            if (!data || data.length === 0) {
                logger.warn(`Order ${orderId} not found`);
                throw new HttpException(
                    `Order with ID ${orderId} not found`,
                    HttpStatus.NOT_FOUND,
                );
            }

            const updatedOrder = data[0];

            // Emit swing:updated event
            try {
                this.swingEventsService.emitSwingUpdated({
                    orderId: orderId,
                    s1_sp_data: updatedOrder.s1_sp_data,
                    s2_sp_data: updatedOrder.s2_sp_data,
                    is_s2: updatedOrder.is_s2 || false,
                    exchangeSegment: updatedOrder.exchange_segment,
                    securityId: updatedOrder.securityid,
                    timestamp: new Date(),
                });
            } catch (eventError: any) {
                // Log but don't fail the update if event emission fails
                logger.warn(
                    `Failed to emit swing:updated event: ${eventError.message}`,
                );
            }

            logger.info(`Successfully updated swing data for order ${orderId}`);
        } catch (error: any) {
            if (error instanceof HttpException) {
                logger.error(`Order update error: ${error.message}`);
                throw error;
            }

            logger.error(
                `Unexpected error updating order: ${error.message}`,
                error,
            );
            throw new HttpException(
                `Failed to update order: ${error.message}`,
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * Delete swing value and reset corresponding TP hit status
     */
    async deleteSwingData(
        orderId: string,
        swingType: 's1' | 's2',
    ): Promise<void> {
        logger.info(`Deleting ${swingType} swing data for order ${orderId}`);

        if (!this.supabaseService.isDatabaseConnected()) {
            logger.error('Database not connected');
            throw new HttpException(
                'Database not connected. Please check Supabase configuration.',
                HttpStatus.SERVICE_UNAVAILABLE,
            );
        }

        try {
            const client = this.supabaseService.getClient();
            if (!client) {
                throw new HttpException(
                    'Database client not available',
                    HttpStatus.SERVICE_UNAVAILABLE,
                );
            }

            // Prepare update object based on swing type
            const updatePayload: any = {};

            if (swingType === 's1') {
                updatePayload.s1_sp_data = null;
                updatePayload.is_tp1_hit = false;
                updatePayload.tp1_hit_at = null;
                updatePayload.tp1_premium_price = null;
                updatePayload.tp1_premium_price_hit_at = null;
            } else if (swingType === 's2') {
                updatePayload.s2_sp_data = null;
                updatePayload.is_tp2_hit = false;
                updatePayload.tp2_hit_at = null;
                updatePayload.tp2_premium_price = null;
                updatePayload.tp2_premium_price_hit_at = null;
                // Also disable is_s2 if deleting swing2
                updatePayload.is_s2 = false;
            }

            // Update the order
            const { data, error } = await client
                .from('trade_orders')
                .update(updatePayload)
                .eq('order_id', orderId)
                .select();

            if (error) {
                logger.error(
                    `Database error deleting ${swingType} swing for order ${orderId}: ${error.message}`,
                );
                throw new HttpException(
                    `Database error: ${error.message}`,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            if (!data || data.length === 0) {
                logger.warn(`Order ${orderId} not found`);
                throw new HttpException(
                    `Order with ID ${orderId} not found`,
                    HttpStatus.NOT_FOUND,
                );
            }

            const updatedOrder = data[0];

            // Emit swing:updated event
            try {
                this.swingEventsService.emitSwingUpdated({
                    orderId: orderId,
                    s1_sp_data: updatedOrder.s1_sp_data,
                    s2_sp_data: updatedOrder.s2_sp_data,
                    is_s2: updatedOrder.is_s2 || false,
                    exchangeSegment: updatedOrder.exchange_segment,
                    securityId: updatedOrder.securityid,
                    timestamp: new Date(),
                });
            } catch (eventError: any) {
                // Log but don't fail the update if event emission fails
                logger.warn(
                    `Failed to emit swing:updated event: ${eventError.message}`,
                );
            }

            logger.info(
                `Successfully deleted ${swingType} swing data for order ${orderId}`,
            );
        } catch (error: any) {
            if (error instanceof HttpException) {
                logger.error(`Swing delete error: ${error.message}`);
                throw error;
            }

            logger.error(
                `Unexpected error deleting swing: ${error.message}`,
                error,
            );
            throw new HttpException(
                `Failed to delete swing: ${error.message}`,
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * Helper function to compare existing order with new order data
     * Returns only the fields that have changed
     */
    private getChangedFields(
        existingOrder: TradeOrder | null,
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
     * Fetch orders from DhanHQ API and save BUY orders to trade_orders table
     */
    async syncOrdersFromDhan(userId: string): Promise<{
        totalFetched: number;
        buyOrdersCount: number;
        savedCount: number;
        updatedCount: number;
    }> {
        logger.info(`Syncing orders from DhanHQ API for user: ${userId}`);

        if (!userId) {
            logger.error('User ID is required to sync orders');
            throw new HttpException(
                'User ID is required. Please authenticate first.',
                HttpStatus.UNAUTHORIZED,
            );
        }

        // Get user's profile to retrieve access token
        const profile = await this.supabaseService.getProfile(userId);

        if (!profile || !profile.dhan_access_token) {
            logger.error(
                `DhanHQ access token not found for user ${userId}. Please set credentials in profile.`,
            );
            throw new HttpException(
                'DhanHQ access token not found. Please set your credentials in the profile settings.',
                HttpStatus.BAD_REQUEST,
            );
        }

        const accessToken = profile.dhan_access_token;

        if (!this.supabaseService.isDatabaseConnected()) {
            logger.error('Database not connected');
            throw new HttpException(
                'Database not connected. Please check Supabase configuration.',
                HttpStatus.SERVICE_UNAVAILABLE,
            );
        }

        try {
            // Fetch orders from DhanHQ API
            const apiUrl = `${config.dhan.baseUrl}/v2/orders`;
            logger.info(`Fetching orders from DhanHQ API: ${apiUrl}`);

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
                logger.error(
                    `DhanHQ API error: ${response.status} - ${errorText}`,
                );
                throw new HttpException(
                    `DhanHQ API error: ${response.status} - ${errorText}`,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            const ordersData: any = await response.json();
            logger.info(`Received orders data from DhanHQ API`);

            // Handle different response formats
            let orders: any[] = [];
            if (Array.isArray(ordersData)) {
                orders = ordersData;
            } else if (ordersData?.data && Array.isArray(ordersData.data)) {
                orders = ordersData.data;
            } else if (ordersData?.orders && Array.isArray(ordersData.orders)) {
                orders = ordersData.orders;
            } else {
                logger.warn('Unexpected orders response format:', ordersData);
                orders = [];
            }

            logger.info(`Total orders fetched from DhanHQ: ${orders.length}`);

            // Filter only BUY orders
            const buyOrders = orders.filter(
                (order) =>
                    order.transactionType === 'BUY' ||
                    order.transaction_type === 'BUY',
            );

            logger.info(`Filtered BUY orders: ${buyOrders.length}`);

            if (buyOrders.length === 0) {
                return {
                    totalFetched: orders.length,
                    buyOrdersCount: 0,
                    savedCount: 0,
                    updatedCount: 0,
                };
            }

            // Get database client
            const client = this.supabaseService.getClient();
            if (!client) {
                throw new HttpException(
                    'Database client not available',
                    HttpStatus.SERVICE_UNAVAILABLE,
                );
            }

            let savedCount = 0;
            let updatedCount = 0;

            // Process each BUY order
            for (const order of buyOrders) {
                try {
                    // Map DhanHQ order fields to database fields
                    const orderId =
                        order.orderId ||
                        order.order_id ||
                        order.exchangeOrderId ||
                        order.exchange_order_id ||
                        '';

                    if (!orderId) {
                        logger.warn('Skipping order without orderId:', order);
                        continue;
                    }

                    // Prepare new order data from API
                    const newOrderData: any = {
                        order_id: orderId,
                        user_id: userId,
                        transaction_type: 'BUY',
                        order_status:
                            order.orderStatus ||
                            order.order_status ||
                            order.status ||
                            'UNKNOWN',
                        exchange_segment:
                            order.exchangeSegment ||
                            order.exchange_segment ||
                            null,
                        order_type: order.orderType || order.order_type || null,
                        trading_symbol:
                            order.tradingSymbol ||
                            order.trading_symbol ||
                            order.symbol ||
                            null,
                        securityid:
                            order.securityId ||
                            order.security_id ||
                            order.securityid ||
                            null,
                        quantity: order.quantity || 0,
                        price: order.price || null,
                        filled_qty:
                            order.filledQuantity ||
                            order.filled_quantity ||
                            order.filled_qty ||
                            0,
                        avg_trading_price:
                            order.averagePrice ||
                            order.average_price ||
                            order.avg_trading_price ||
                            null,
                    };

                    // Check if order already exists - fetch full order to compare
                    const { data: existingOrderData } = await client
                        .from('trade_orders')
                        .select('*')
                        .eq('order_id', orderId)
                        .single();

                    if (existingOrderData) {
                        // Order exists - get only changed fields
                        const existingOrder: TradeOrder = existingOrderData;
                        const changedFields = this.getChangedFields(
                            existingOrder,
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
                                logger.error(
                                    `Error updating order ${orderId}:`,
                                    updateError,
                                );
                            } else {
                                updatedCount++;
                                logger.debug(
                                    `Updated order ${orderId} with changed fields: ${Object.keys(updateFields).join(', ')}`,
                                );
                            }
                        } else {
                            logger.debug(
                                `Order ${orderId} exists but no changes detected, skipping update`,
                            );
                        }
                    } else {
                        // Insert new order
                        const { error: insertError } = await client
                            .from('trade_orders')
                            .insert(newOrderData);

                        if (insertError) {
                            logger.error(
                                `Error inserting order ${orderId}:`,
                                insertError,
                            );
                        } else {
                            savedCount++;
                            logger.debug(`Saved new order: ${orderId}`);
                        }
                    }
                } catch (orderError: any) {
                    logger.error(
                        `Error processing order: ${orderError.message}`,
                        orderError,
                    );
                    // Continue with next order
                }
            }

            logger.info(
                `Orders sync completed. Total: ${orders.length}, BUY: ${buyOrders.length}, Saved: ${savedCount}, Updated: ${updatedCount}`,
            );

            return {
                totalFetched: orders.length,
                buyOrdersCount: buyOrders.length,
                savedCount,
                updatedCount,
            };
        } catch (error: any) {
            if (error instanceof HttpException) {
                logger.error(`Orders sync error: ${error.message}`);
                throw error;
            }

            logger.error(
                `Unexpected error syncing orders: ${error.message}`,
                error,
            );
            throw new HttpException(
                `Failed to sync orders: ${error.message}`,
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }
}
