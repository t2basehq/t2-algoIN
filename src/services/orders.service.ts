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
import { roundToTick, getTickSize } from '../utils/tickSize.js';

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
    // New fields from Dhan API
    exchange_order_id?: string;
    correlation_id?: string;
    dhan_client_id?: string;
    product_type?: string;
    validity?: string;
    variety?: string;
    exchange?: string;
    disclosed_quantity?: number;
    pending_quantity?: number;
    cancelled_quantity?: number;
    trigger_price?: number;
    order_date_time?: string;
    order_entry_time?: string;
    order_modify_time?: string;
    order_cancel_time?: string;
    message?: string;
    after_market_order?: boolean;
    amo_time?: string;
    bo_profit_value?: number;
    bo_stop_loss_value?: number;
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
                    // New fields from Dhan API
                    exchangeOrderId: dbOrder.exchange_order_id,
                    correlationId: dbOrder.correlation_id,
                    dhanClientId: dbOrder.dhan_client_id,
                    productType: dbOrder.product_type,
                    validity: dbOrder.validity,
                    variety: dbOrder.variety,
                    exchange: dbOrder.exchange,
                    disclosedQuantity: dbOrder.disclosed_quantity,
                    pendingQuantity: dbOrder.pending_quantity,
                    cancelledQuantity: dbOrder.cancelled_quantity,
                    triggerPrice: dbOrder.trigger_price,
                    orderDateTime: dbOrder.order_date_time,
                    orderEntryTime: dbOrder.order_entry_time,
                    orderModifyTime: dbOrder.order_modify_time,
                    orderCancelTime: dbOrder.order_cancel_time,
                    message: dbOrder.message,
                    afterMarketOrder: dbOrder.after_market_order,
                    amoTime: dbOrder.amo_time,
                    boProfitValue: dbOrder.bo_profit_value,
                    boStopLossValue: dbOrder.bo_stop_loss_value,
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
                            'exchange_order_id',
                            'correlation_id',
                            'dhan_client_id',
                            'product_type',
                            'validity',
                            'variety',
                            'exchange',
                            'disclosed_quantity',
                            'pending_quantity',
                            'cancelled_quantity',
                            'trigger_price',
                            'order_date_time',
                            'order_entry_time',
                            'order_modify_time',
                            'order_cancel_time',
                            'message',
                            'after_market_order',
                            'amo_time',
                            'bo_profit_value',
                            'bo_stop_loss_value',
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

        // Compare new identification fields
        if (
            newOrderData.exchange_order_id !== undefined &&
            newOrderData.exchange_order_id !== existingOrder.exchange_order_id
        ) {
            changedFields.exchange_order_id = newOrderData.exchange_order_id;
        }

        if (
            newOrderData.correlation_id !== undefined &&
            newOrderData.correlation_id !== existingOrder.correlation_id
        ) {
            changedFields.correlation_id = newOrderData.correlation_id;
        }

        if (
            newOrderData.dhan_client_id !== undefined &&
            newOrderData.dhan_client_id !== existingOrder.dhan_client_id
        ) {
            changedFields.dhan_client_id = newOrderData.dhan_client_id;
        }

        // Compare order detail fields
        if (
            newOrderData.product_type !== undefined &&
            newOrderData.product_type !== existingOrder.product_type
        ) {
            changedFields.product_type = newOrderData.product_type;
        }

        if (
            newOrderData.validity !== undefined &&
            newOrderData.validity !== existingOrder.validity
        ) {
            changedFields.validity = newOrderData.validity;
        }

        if (
            newOrderData.variety !== undefined &&
            newOrderData.variety !== existingOrder.variety
        ) {
            changedFields.variety = newOrderData.variety;
        }

        if (
            newOrderData.exchange !== undefined &&
            newOrderData.exchange !== existingOrder.exchange
        ) {
            changedFields.exchange = newOrderData.exchange;
        }

        // Compare quantity fields
        const existingDisclosedQty = existingOrder.disclosed_quantity ?? null;
        const newDisclosedQty = newOrderData.disclosed_quantity ?? null;
        if (newDisclosedQty !== existingDisclosedQty) {
            changedFields.disclosed_quantity = newDisclosedQty;
        }

        const existingPendingQty = existingOrder.pending_quantity ?? null;
        const newPendingQty = newOrderData.pending_quantity ?? null;
        if (newPendingQty !== existingPendingQty) {
            changedFields.pending_quantity = newPendingQty;
        }

        const existingCancelledQty = existingOrder.cancelled_quantity ?? null;
        const newCancelledQty = newOrderData.cancelled_quantity ?? null;
        if (newCancelledQty !== existingCancelledQty) {
            changedFields.cancelled_quantity = newCancelledQty;
        }

        // Compare price fields
        const existingTriggerPrice = existingOrder.trigger_price ?? null;
        const newTriggerPrice = newOrderData.trigger_price ?? null;
        if (newTriggerPrice !== existingTriggerPrice) {
            changedFields.trigger_price = newTriggerPrice;
        }

        // Compare timestamp fields
        if (
            newOrderData.order_date_time !== undefined &&
            newOrderData.order_date_time !== existingOrder.order_date_time
        ) {
            changedFields.order_date_time = newOrderData.order_date_time;
        }

        if (
            newOrderData.order_entry_time !== undefined &&
            newOrderData.order_entry_time !== existingOrder.order_entry_time
        ) {
            changedFields.order_entry_time = newOrderData.order_entry_time;
        }

        if (
            newOrderData.order_modify_time !== undefined &&
            newOrderData.order_modify_time !== existingOrder.order_modify_time
        ) {
            changedFields.order_modify_time = newOrderData.order_modify_time;
        }

        if (
            newOrderData.order_cancel_time !== undefined &&
            newOrderData.order_cancel_time !== existingOrder.order_cancel_time
        ) {
            changedFields.order_cancel_time = newOrderData.order_cancel_time;
        }

        // Compare metadata fields
        if (
            newOrderData.message !== undefined &&
            newOrderData.message !== existingOrder.message
        ) {
            changedFields.message = newOrderData.message;
        }

        if (
            newOrderData.after_market_order !== undefined &&
            newOrderData.after_market_order !== existingOrder.after_market_order
        ) {
            changedFields.after_market_order = newOrderData.after_market_order;
        }

        if (
            newOrderData.amo_time !== undefined &&
            newOrderData.amo_time !== existingOrder.amo_time
        ) {
            changedFields.amo_time = newOrderData.amo_time;
        }

        const existingBoProfit = existingOrder.bo_profit_value ?? null;
        const newBoProfit = newOrderData.bo_profit_value ?? null;
        if (newBoProfit !== existingBoProfit) {
            changedFields.bo_profit_value = newBoProfit;
        }

        const existingBoStopLoss = existingOrder.bo_stop_loss_value ?? null;
        const newBoStopLoss = newOrderData.bo_stop_loss_value ?? null;
        if (newBoStopLoss !== existingBoStopLoss) {
            changedFields.bo_stop_loss_value = newBoStopLoss;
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
                        // Core identification fields
                        exchange_order_id:
                            order.exchangeOrderId ||
                            order.exchange_order_id ||
                            null,
                        correlation_id:
                            order.correlationId || order.correlation_id || null,
                        dhan_client_id:
                            order.dhanClientId || order.dhan_client_id || null,
                        // Order details
                        product_type:
                            order.productType || order.product_type || null,
                        validity: order.validity || null,
                        variety: order.variety || null,
                        exchange: order.exchange || null,
                        // Quantity fields
                        disclosed_quantity:
                            order.disclosedQuantity ||
                            order.disclosed_quantity ||
                            null,
                        pending_quantity:
                            order.pendingQuantity ||
                            order.pending_quantity ||
                            null,
                        cancelled_quantity:
                            order.cancelledQuantity ||
                            order.cancelled_quantity ||
                            null,
                        // Price fields
                        trigger_price:
                            order.triggerPrice || order.trigger_price || null,
                        // Timestamp fields - convert to ISO string if provided
                        order_date_time: order.orderDateTime
                            ? new Date(order.orderDateTime).toISOString()
                            : order.order_date_time
                              ? new Date(order.order_date_time).toISOString()
                              : null,
                        order_entry_time: order.orderEntryTime
                            ? new Date(order.orderEntryTime).toISOString()
                            : order.order_entry_time
                              ? new Date(order.order_entry_time).toISOString()
                              : null,
                        order_modify_time: order.orderModifyTime
                            ? new Date(order.orderModifyTime).toISOString()
                            : order.order_modify_time
                              ? new Date(order.order_modify_time).toISOString()
                              : null,
                        order_cancel_time: order.orderCancelTime
                            ? new Date(order.orderCancelTime).toISOString()
                            : order.order_cancel_time
                              ? new Date(order.order_cancel_time).toISOString()
                              : null,
                        // Additional metadata
                        message: order.message || null,
                        after_market_order:
                            order.afterMarketOrder !== undefined
                                ? order.afterMarketOrder
                                : order.after_market_order !== undefined
                                  ? order.after_market_order
                                  : false,
                        amo_time: order.amoTime || order.amo_time || null,
                        bo_profit_value:
                            order.boProfitValue ||
                            order.bo_profit_value ||
                            null,
                        bo_stop_loss_value:
                            order.boStopLossValue ||
                            order.bo_stop_loss_value ||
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

    /**
     * Place SELL order via Dhan API when TP1 is hit
     * This is called immediately after TP1 detection
     */
    async placeTP1SellOrder(
        userId: string,
        orderId: string,
    ): Promise<{
        success: boolean;
        orderId?: string;
        exchangeOrderId?: string;
        message: string;
    }> {
        logger.info(
            `Placing TP1 SELL order for order ${orderId} for user ${userId}`,
        );

        try {
            // 1. Get user profile to fetch dhan_client_id and access token
            const profile = await this.supabaseService.getProfile(userId);
            if (!profile || !profile.dhan_access_token) {
                const errorMsg = `DhanHQ access token not found for user ${userId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!profile.dhan_client_id) {
                const errorMsg = `DhanHQ client ID not found for user ${userId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const accessToken = profile.dhan_access_token;
            const dhanClientId = profile.dhan_client_id;

            // 2. Get order details from database
            if (!this.supabaseService.isDatabaseConnected()) {
                const errorMsg = 'Database not connected';
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const client = this.supabaseService.getClient();
            if (!client) {
                const errorMsg = 'Database client not available';
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const { data: orderData, error: orderError } = await client
                .from('trade_orders')
                .select(
                    'correlation_id, exchange_segment, product_type, validity, securityid, quantity',
                )
                .eq('order_id', orderId)
                .single();

            if (orderError || !orderData) {
                const errorMsg = `Order ${orderId} not found in database`;
                logger.error(errorMsg, orderError);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // Validate required fields
            if (!orderData.exchange_segment) {
                const errorMsg = `Exchange segment missing for order ${orderId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!orderData.securityid) {
                const errorMsg = `Security ID missing for order ${orderId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!orderData.quantity || orderData.quantity <= 0) {
                const errorMsg = `Invalid quantity for order ${orderId}: ${orderData.quantity}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // 3. Calculate quantity (divide by 2)
            // For NSE_FNO orders, ensure quantity is in multiples of 65 (lot size)
            let sellQuantity: number;
            const exchangeSegment = orderData.exchange_segment;

            if (exchangeSegment === 'NSE_FNO') {
                // Special handling for NSE F&O orders
                const originalQuantity = orderData.quantity;

                // If quantity is exactly 65, sell all 65
                if (originalQuantity === 65) {
                    sellQuantity = 65;
                } else {
                    // Calculate half quantity
                    const halfQuantity = Math.floor(originalQuantity / 2);

                    // Round down to nearest multiple of 65
                    sellQuantity = Math.floor(halfQuantity / 65) * 65;

                    // Ensure we don't sell 0 (minimum should be 65 if original quantity allows)
                    if (sellQuantity === 0 && originalQuantity >= 65) {
                        sellQuantity = 65;
                    }
                }

                logger.info(
                    `NSE_FNO order quantity calculation: Original=${originalQuantity}, Half=${Math.floor(originalQuantity / 2)}, Final Sell Quantity=${sellQuantity}`,
                );
            } else {
                // For non-NSE_FNO orders, use simple division by 2
                sellQuantity = Math.floor(orderData.quantity / 2);
            }

            if (sellQuantity <= 0) {
                const errorMsg = `Calculated sell quantity is 0 or negative for order ${orderId}. Original quantity: ${orderData.quantity}, Exchange: ${exchangeSegment}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // 4. Prepare request body
            const requestBody = {
                dhanClientId: dhanClientId,
                transactionType: 'SELL',
                exchangeSegment: orderData.exchange_segment,
                productType: orderData.product_type || 'INTRADAY',
                orderType: 'MARKET',
                validity: orderData.validity || 'DAY',
                securityId: String(orderData.securityid),
                quantity: sellQuantity,
                afterMarketOrder: false,
            };

            logger.info(
                `Placing SELL order via Dhan API for order ${orderId}:`,
                JSON.stringify(requestBody, null, 2),
            );

            // 5. Call Dhan API
            const apiUrl = `${config.dhan.baseUrl}/v2/orders`;
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'access-token': accessToken,
                },
                body: JSON.stringify(requestBody),
            });

            // Log request body to console after API call
            console.log(
                `[TP1 SELL Order] Request Body for order ${orderId}:`,
                JSON.stringify(requestBody, null, 2),
            );

            if (!response.ok) {
                const errorText = await response.text();
                logger.error(
                    `DhanHQ API error placing SELL order: ${response.status} - ${errorText}`,
                );
                return {
                    success: false,
                    message: `DhanHQ API error: ${response.status} - ${errorText}`,
                };
            }

            const responseData: any = await response.json();
            logger.info(
                `SELL order placed successfully for order ${orderId}:`,
                JSON.stringify(responseData, null, 2),
            );

            // Extract order ID from response
            const placedOrderId =
                responseData.orderId ||
                responseData.order_id ||
                responseData.data?.orderId ||
                responseData.data?.order_id ||
                null;

            const exchangeOrderId =
                responseData.exchangeOrderId ||
                responseData.exchange_order_id ||
                responseData.data?.exchangeOrderId ||
                responseData.data?.exchange_order_id ||
                null;

            return {
                success: true,
                orderId: placedOrderId,
                exchangeOrderId: exchangeOrderId,
                message: `SELL order placed successfully. Quantity: ${sellQuantity}`,
            };
        } catch (error: any) {
            logger.error(
                `Unexpected error placing TP1 SELL order for order ${orderId}: ${error.message}`,
                error,
            );
            return {
                success: false,
                message: `Failed to place order: ${error.message}`,
            };
        }
    }

    /**
     * Calculate stop limit price for STOP-LOSS-LIMIT order
     * buffer = Math.max(entryPrice * 0.001, 0.05)
     * limitPrice = entryPrice - buffer
     * @param entryPrice Entry price
     * @param exchangeSegment Exchange segment for tick size calculation
     * @returns Buffer, raw limit price, and rounded limit price
     */
    private calculateStopLimit(
        entryPrice: number,
        exchangeSegment: string,
    ): {
        buffer: number;
        rawLimitPrice: number;
        roundedLimitPrice: number;
    } {
        const buffer = Math.max(entryPrice * 0.001, 0.05);
        const rawLimitPrice = entryPrice - buffer;
        const roundedLimitPrice = roundToTick(rawLimitPrice, exchangeSegment);
        return { buffer, rawLimitPrice, roundedLimitPrice };
    }

    /**
     * Place STOP-LOSS-LIMIT SELL order after TP1 is hit if S2 swing exists
     * This places a STOP_LOSS order with triggerPrice at entry price and limitPrice below entry price
     */
    async placeTP1StopLossOrder(
        userId: string,
        orderId: string,
        tp1SellQuantity: number,
        ltpAtTP1: number,
    ): Promise<{
        success: boolean;
        orderId?: string;
        exchangeOrderId?: string;
        message: string;
    }> {
        logger.info(
            `Placing TP1 STOP-LOSS-LIMIT SELL order for remaining quantity after TP1 for order ${orderId} for user ${userId}`,
        );

        try {
            // 1. Get user profile to fetch dhan_client_id and access token
            const profile = await this.supabaseService.getProfile(userId);
            if (!profile || !profile.dhan_access_token) {
                const errorMsg = `DhanHQ access token not found for user ${userId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!profile.dhan_client_id) {
                const errorMsg = `DhanHQ client ID not found for user ${userId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const accessToken = profile.dhan_access_token;
            const dhanClientId = profile.dhan_client_id;

            // 2. Get order details from database
            if (!this.supabaseService.isDatabaseConnected()) {
                const errorMsg = 'Database not connected';
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const client = this.supabaseService.getClient();
            if (!client) {
                const errorMsg = 'Database client not available';
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const { data: orderData, error: orderError } = await client
                .from('trade_orders')
                .select(
                    'exchange_segment, product_type, validity, securityid, quantity, price, s2_sp_data',
                )
                .eq('order_id', orderId)
                .single();

            if (orderError || !orderData) {
                const errorMsg = `Order ${orderId} not found in database`;
                logger.error(errorMsg, orderError);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // Check if S2 swing exists
            if (!orderData.s2_sp_data || orderData.s2_sp_data === null) {
                const errorMsg = `S2 swing not found for order ${orderId}`;
                logger.info(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // Validate required fields
            if (!orderData.exchange_segment) {
                const errorMsg = `Exchange segment missing for order ${orderId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!orderData.securityid) {
                const errorMsg = `Security ID missing for order ${orderId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!orderData.price || orderData.price <= 0) {
                const errorMsg = `Entry price missing or invalid for order ${orderId}: ${orderData.price}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!orderData.quantity || orderData.quantity <= 0) {
                const errorMsg = `Invalid quantity for order ${orderId}: ${orderData.quantity}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // 3. Calculate remaining quantity after TP1 sell
            const originalQuantity = orderData.quantity;
            const remainingQuantity = originalQuantity - tp1SellQuantity;

            if (remainingQuantity <= 0) {
                const errorMsg = `No remaining quantity to sell for order ${orderId}. Original: ${originalQuantity}, TP1 Sold: ${tp1SellQuantity}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // 4. For NSE_FNO orders, ensure quantity is in multiples of 65
            let sellQuantity: number;
            const exchangeSegment = orderData.exchange_segment;

            if (exchangeSegment === 'NSE_FNO') {
                // Round down to nearest multiple of 65
                sellQuantity = Math.floor(remainingQuantity / 65) * 65;

                // Ensure we don't sell 0 (minimum should be 65 if remaining quantity allows)
                if (sellQuantity === 0 && remainingQuantity >= 65) {
                    sellQuantity = 65;
                } else if (sellQuantity === 0) {
                    const errorMsg = `Remaining quantity ${remainingQuantity} is less than minimum lot size 65 for NSE_FNO order ${orderId}`;
                    logger.error(errorMsg);
                    return {
                        success: false,
                        message: errorMsg,
                    };
                }
            } else {
                // For non-NSE_FNO orders, use remaining quantity as is
                sellQuantity = remainingQuantity;
            }

            if (sellQuantity <= 0) {
                const errorMsg = `Calculated sell quantity is 0 or negative for order ${orderId}. Remaining quantity: ${remainingQuantity}, Exchange: ${exchangeSegment}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // 5. Calculate stop limit price
            const entryPrice = Number(orderData.price);
            const tickSize = getTickSize(exchangeSegment);

            // Calculate raw prices
            const { buffer, rawLimitPrice, roundedLimitPrice } =
                this.calculateStopLimit(entryPrice, exchangeSegment);
            const rawTriggerPrice = entryPrice;

            // Round prices to tick size
            let triggerPrice = roundToTick(rawTriggerPrice, exchangeSegment);
            let limitPrice = roundedLimitPrice;

            // 6. Ensure SELL STOP_LOSS rules: triggerPrice > price, minimum 1 tick gap
            // For SELL STOP_LOSS orders, triggerPrice must be greater than limitPrice
            // and there must be at least 1 tick gap between them
            if (triggerPrice <= limitPrice) {
                // Ensure minimum 1 tick gap
                limitPrice = triggerPrice - tickSize;
                // Re-round to ensure tick compliance
                limitPrice = roundToTick(limitPrice, exchangeSegment);
            }

            // Validate minimum 1 tick gap
            const priceGap = triggerPrice - limitPrice;
            if (priceGap < tickSize) {
                // Adjust limitPrice to ensure minimum 1 tick gap
                limitPrice = triggerPrice - tickSize;
                limitPrice = roundToTick(limitPrice, exchangeSegment);
            }

            // 7. Validate Dhan's mandatory validations
            // triggerPrice > limitPrice with minimum 1 tick gap (should always be true after above adjustments)
            if (triggerPrice <= limitPrice) {
                const errorMsg = `Invalid stop-loss parameters: triggerPrice (${triggerPrice}) must be > limitPrice (${limitPrice}) with minimum 1 tick gap`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // triggerPrice must be below LTP so the order does not fill instantly
            if (triggerPrice >= ltpAtTP1) {
                const errorMsg = `Invalid stop-loss parameters: triggerPrice (${triggerPrice}) must be below LTP (${ltpAtTP1}) to prevent instant execution`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // 8. Log price calculation details before order placement
            logger.info(
                `[TP1 STOP-LOSS Price Calculation] Order ${orderId}:`,
                JSON.stringify(
                    {
                        exchangeSegment,
                        tickSize,
                        entryPrice,
                        buffer,
                        rawTriggerPrice,
                        roundedTriggerPrice: triggerPrice,
                        rawLimitPrice,
                        roundedLimitPrice: limitPrice,
                        priceGap,
                        ltpAtTP1,
                    },
                    null,
                    2,
                ),
            );

            console.log(
                `[TP1 STOP-LOSS Price Calculation] Order ${orderId}:`,
                JSON.stringify(
                    {
                        exchangeSegment,
                        tickSize,
                        entryPrice,
                        buffer,
                        rawTriggerPrice,
                        roundedTriggerPrice: triggerPrice,
                        rawLimitPrice,
                        roundedLimitPrice: limitPrice,
                        priceGap,
                        ltpAtTP1,
                    },
                    null,
                    2,
                ),
            );

            // 9. Prepare request body (STOP_LOSS order) with tick-rounded prices
            const requestBody = {
                dhanClientId: dhanClientId,
                transactionType: 'SELL',
                exchangeSegment: orderData.exchange_segment,
                productType: 'INTRADAY',
                orderType: 'STOP_LOSS',
                validity: 'DAY',
                securityId: String(orderData.securityid),
                quantity: sellQuantity,
                triggerPrice: triggerPrice,
                price: limitPrice,
                afterMarketOrder: false,
            };

            // 10. Log final request body before API call
            logger.info(
                `[TP1 STOP-LOSS Order Request] Order ${orderId}:`,
                JSON.stringify(requestBody, null, 2),
            );

            console.log(
                `[TP1 STOP-LOSS Order Request] Order ${orderId}:`,
                JSON.stringify(requestBody, null, 2),
            );

            // 11. Call Dhan API
            const apiUrl = `${config.dhan.baseUrl}/v2/orders`;

            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'access-token': accessToken,
                },
                body: JSON.stringify(requestBody),
            });

            if (!response.ok) {
                const errorText = await response.text();
                logger.error(
                    `DhanHQ API error placing STOP-LOSS SELL order: ${response.status} - ${errorText}`,
                );
                return {
                    success: false,
                    message: `DhanHQ API error: ${response.status} - ${errorText}`,
                };
            }

            const responseData: any = await response.json();
            logger.info(
                `STOP-LOSS SELL order placed successfully after TP1 for order ${orderId}:`,
                JSON.stringify(responseData, null, 2),
            );

            // Extract order ID from response
            const placedOrderId =
                responseData.orderId ||
                responseData.order_id ||
                responseData.data?.orderId ||
                responseData.data?.order_id ||
                null;

            const exchangeOrderId =
                responseData.exchangeOrderId ||
                responseData.exchange_order_id ||
                responseData.data?.exchangeOrderId ||
                responseData.data?.exchange_order_id ||
                null;

            return {
                success: true,
                orderId: placedOrderId,
                exchangeOrderId: exchangeOrderId,
                message: `STOP-LOSS SELL order placed successfully. Quantity: ${sellQuantity}, TriggerPrice: ${triggerPrice}, LimitPrice: ${limitPrice}`,
            };
        } catch (error: any) {
            logger.error(
                `Unexpected error placing TP1 STOP-LOSS SELL order for order ${orderId}: ${error.message}`,
                error,
            );
            return {
                success: false,
                message: `Failed to place order: ${error.message}`,
            };
        }
    }
    /**
     * Find STOP_LOSS order ID that was placed after TP1
     * Fetches from Dhan API and finds the most recent STOP_LOSS SELL order
     */
    async findLimitOrderId(
        userId: string,
        originalOrderId: string,
        securityId: string,
    ): Promise<{
        success: boolean;
        limitOrderId?: string;
        message: string;
    }> {
        logger.info(
            `Finding STOP_LOSS order ID for order ${originalOrderId} and security ${securityId}`,
        );

        try {
            // 1. Get user profile to fetch access token
            const profile = await this.supabaseService.getProfile(userId);
            if (!profile || !profile.dhan_access_token) {
                const errorMsg = `DhanHQ access token not found for user ${userId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const accessToken = profile.dhan_access_token;

            // 2. Fetch orders from Dhan API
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
                logger.error(
                    `DhanHQ API error fetching orders: ${response.status} - ${errorText}`,
                );
                return {
                    success: false,
                    message: `DhanHQ API error: ${response.status} - ${errorText}`,
                };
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
            }

            // 3. Find STOP_LOSS SELL order for this security
            // Filter: SELL orders, STOP_LOSS type, matching securityId, most recent
            const stopLossOrders = orders
                .filter(
                    (order) =>
                        (order.transactionType === 'SELL' ||
                            order.transaction_type === 'SELL') &&
                        (order.orderType === 'STOP_LOSS' ||
                            order.order_type === 'STOP_LOSS') &&
                        (String(order.securityId) === String(securityId) ||
                            String(order.security_id) === String(securityId) ||
                            String(order.securityid) === String(securityId)),
                )
                .sort((a, b) => {
                    // Sort by order entry time (most recent first)
                    const timeA =
                        new Date(
                            a.orderEntryTime ||
                                a.order_entry_time ||
                                a.orderDateTime ||
                                a.order_date_time ||
                                0,
                        ).getTime() || 0;
                    const timeB =
                        new Date(
                            b.orderEntryTime ||
                                b.order_entry_time ||
                                b.orderDateTime ||
                                b.order_date_time ||
                                0,
                        ).getTime() || 0;
                    return timeB - timeA; // Descending (newest first)
                });

            if (stopLossOrders.length === 0) {
                const errorMsg = `No STOP_LOSS SELL order found for security ${securityId}`;
                logger.warn(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // Get the most recent STOP_LOSS order
            const stopLossOrder = stopLossOrders[0];
            const limitOrderId =
                stopLossOrder.orderId ||
                stopLossOrder.order_id ||
                stopLossOrder.exchangeOrderId ||
                stopLossOrder.exchange_order_id ||
                null;

            if (!limitOrderId) {
                const errorMsg = `STOP_LOSS order found but no order ID available`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            logger.info(
                `Found STOP_LOSS order ID: ${limitOrderId} for security ${securityId}`,
            );

            return {
                success: true,
                limitOrderId: limitOrderId,
                message: `STOP_LOSS order ID found: ${limitOrderId}`,
            };
        } catch (error: any) {
            logger.error(
                `Unexpected error finding STOP_LOSS order ID: ${error.message}`,
                error,
            );
            return {
                success: false,
                message: `Failed to find STOP_LOSS order: ${error.message}`,
            };
        }
    }

    /**
     * Cancel order via Dhan API
     * Used to cancel LIMIT order before placing TP2 MARKET order
     */
    async cancelOrder(
        userId: string,
        orderIdToCancel: string,
    ): Promise<{
        success: boolean;
        message: string;
    }> {
        logger.info(`Cancelling order ${orderIdToCancel} for user ${userId}`);

        try {
            // 1. Get user profile to fetch access token
            const profile = await this.supabaseService.getProfile(userId);
            if (!profile || !profile.dhan_access_token) {
                const errorMsg = `DhanHQ access token not found for user ${userId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const accessToken = profile.dhan_access_token;

            // 2. Call Dhan API to cancel order
            const apiUrl = `${config.dhan.baseUrl}/v2/orders/${orderIdToCancel}`;

            logger.info(`Cancelling order via Dhan API: ${apiUrl}`);

            // Log cancellation request
            console.log(
                `[Cancel Order] Cancelling order ${orderIdToCancel} for user ${userId}`,
            );

            const response = await fetch(apiUrl, {
                method: 'DELETE',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'access-token': accessToken,
                },
            });

            // Log response
            console.log(
                `[Cancel Order] Response for order ${orderIdToCancel}: Status ${response.status}`,
            );

            if (!response.ok) {
                const errorText = await response.text();
                logger.error(
                    `DhanHQ API error cancelling order: ${response.status} - ${errorText}`,
                );
                return {
                    success: false,
                    message: `DhanHQ API error: ${response.status} - ${errorText}`,
                };
            }

            const responseData: any = await response.json();
            logger.info(
                `Order cancelled successfully: ${orderIdToCancel}`,
                JSON.stringify(responseData, null, 2),
            );

            return {
                success: true,
                message: `Order ${orderIdToCancel} cancelled successfully`,
            };
        } catch (error: any) {
            logger.error(
                `Unexpected error cancelling order ${orderIdToCancel}: ${error.message}`,
                error,
            );
            return {
                success: false,
                message: `Failed to cancel order: ${error.message}`,
            };
        }
    }

    /**
     * Place MARKET SELL order via Dhan API when TP2 is hit
     * This places a MARKET order for remaining quantity after TP1 and LIMIT order
     */
    async placeTP2SellOrder(
        userId: string,
        orderId: string,
    ): Promise<{
        success: boolean;
        orderId?: string;
        exchangeOrderId?: string;
        message: string;
    }> {
        logger.info(
            `Placing TP2 MARKET SELL order for order ${orderId} for user ${userId}`,
        );

        try {
            // 1. Get user profile to fetch dhan_client_id and access token
            const profile = await this.supabaseService.getProfile(userId);
            if (!profile || !profile.dhan_access_token) {
                const errorMsg = `DhanHQ access token not found for user ${userId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!profile.dhan_client_id) {
                const errorMsg = `DhanHQ client ID not found for user ${userId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const accessToken = profile.dhan_access_token;
            const dhanClientId = profile.dhan_client_id;

            // 2. Get order details from database
            if (!this.supabaseService.isDatabaseConnected()) {
                const errorMsg = 'Database not connected';
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const client = this.supabaseService.getClient();
            if (!client) {
                const errorMsg = 'Database client not available';
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            const { data: orderData, error: orderError } = await client
                .from('trade_orders')
                .select(
                    'exchange_segment, product_type, validity, securityid, quantity',
                )
                .eq('order_id', orderId)
                .single();

            if (orderError || !orderData) {
                const errorMsg = `Order ${orderId} not found in database`;
                logger.error(errorMsg, orderError);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // Validate required fields
            if (!orderData.exchange_segment) {
                const errorMsg = `Exchange segment missing for order ${orderId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!orderData.securityid) {
                const errorMsg = `Security ID missing for order ${orderId}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            if (!orderData.quantity || orderData.quantity <= 0) {
                const errorMsg = `Invalid quantity for order ${orderId}: ${orderData.quantity}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // 3. Calculate remaining quantity
            // Remaining = Original - TP1 Sold - LIMIT Order Quantity
            // We need to fetch TP1 sell quantity and LIMIT order quantity
            // For now, we'll calculate: Original - (Original / 2) - (Remaining after TP1 / 2)
            // Actually, simpler: Remaining = Original - TP1 Sold - LIMIT Sold
            // But we need to know LIMIT order quantity. Let's fetch from Dhan orders API or calculate

            // Calculate TP1 sell quantity
            let tp1SellQuantity: number;
            if (orderData.exchange_segment === 'NSE_FNO') {
                const originalQty = orderData.quantity;
                if (originalQty === 65) {
                    tp1SellQuantity = 65;
                } else {
                    const halfQty = Math.floor(originalQty / 2);
                    tp1SellQuantity = Math.floor(halfQty / 65) * 65;
                    if (tp1SellQuantity === 0 && originalQty >= 65) {
                        tp1SellQuantity = 65;
                    }
                }
            } else {
                tp1SellQuantity = Math.floor(orderData.quantity / 2);
            }

            // Calculate LIMIT order quantity (remaining after TP1)
            const remainingAfterTP1 = orderData.quantity - tp1SellQuantity;
            let limitOrderQuantity: number;
            if (orderData.exchange_segment === 'NSE_FNO') {
                limitOrderQuantity = Math.floor(remainingAfterTP1 / 65) * 65;
                if (limitOrderQuantity === 0 && remainingAfterTP1 >= 65) {
                    limitOrderQuantity = 65;
                }
            } else {
                limitOrderQuantity = remainingAfterTP1;
            }

            // Calculate final remaining quantity for TP2
            const remainingQuantity =
                orderData.quantity - tp1SellQuantity - limitOrderQuantity;

            if (remainingQuantity <= 0) {
                const errorMsg = `No remaining quantity to sell for TP2. Original: ${orderData.quantity}, TP1 Sold: ${tp1SellQuantity}, LIMIT Sold: ${limitOrderQuantity}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // 4. For NSE_FNO orders, ensure quantity is in multiples of 65
            let sellQuantity: number;
            const exchangeSegment = orderData.exchange_segment;

            if (exchangeSegment === 'NSE_FNO') {
                // Round down to nearest multiple of 65
                sellQuantity = Math.floor(remainingQuantity / 65) * 65;

                // Ensure we don't sell 0 (minimum should be 65 if remaining quantity allows)
                if (sellQuantity === 0 && remainingQuantity >= 65) {
                    sellQuantity = 65;
                } else if (sellQuantity === 0) {
                    const errorMsg = `Remaining quantity ${remainingQuantity} is less than minimum lot size 65 for NSE_FNO order ${orderId}`;
                    logger.error(errorMsg);
                    return {
                        success: false,
                        message: errorMsg,
                    };
                }
            } else {
                // For non-NSE_FNO orders, use remaining quantity as is
                sellQuantity = remainingQuantity;
            }

            if (sellQuantity <= 0) {
                const errorMsg = `Calculated sell quantity is 0 or negative for order ${orderId}. Remaining quantity: ${remainingQuantity}, Exchange: ${exchangeSegment}`;
                logger.error(errorMsg);
                return {
                    success: false,
                    message: errorMsg,
                };
            }

            // 5. Prepare request body (MARKET order for remaining quantity)
            const requestBody = {
                dhanClientId: dhanClientId,
                transactionType: 'SELL',
                exchangeSegment: orderData.exchange_segment,
                productType: orderData.product_type || 'INTRADAY',
                orderType: 'MARKET',
                validity: orderData.validity || 'DAY',
                securityId: String(orderData.securityid),
                quantity: sellQuantity,
                afterMarketOrder: false,
            };

            logger.info(
                `Placing TP2 MARKET SELL order for order ${orderId}:`,
                JSON.stringify(requestBody, null, 2),
            );

            // 6. Call Dhan API
            const apiUrl = `${config.dhan.baseUrl}/v2/orders`;

            // Log request body to console before API call
            console.log(
                `[TP2 MARKET SELL Order] Request Body for order ${orderId}:`,
                JSON.stringify(requestBody, null, 2),
            );

            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'access-token': accessToken,
                },
                body: JSON.stringify(requestBody),
            });

            // Log request body to console after API call
            console.log(
                `[TP2 MARKET SELL Order] Request Body sent for order ${orderId}:`,
                JSON.stringify(requestBody, null, 2),
            );

            if (!response.ok) {
                const errorText = await response.text();
                logger.error(
                    `DhanHQ API error placing TP2 MARKET SELL order: ${response.status} - ${errorText}`,
                );
                return {
                    success: false,
                    message: `DhanHQ API error: ${response.status} - ${errorText}`,
                };
            }

            const responseData: any = await response.json();
            logger.info(
                `TP2 MARKET SELL order placed successfully for order ${orderId}:`,
                JSON.stringify(responseData, null, 2),
            );

            // Extract order ID from response
            const placedOrderId =
                responseData.orderId ||
                responseData.order_id ||
                responseData.data?.orderId ||
                responseData.data?.order_id ||
                null;

            const exchangeOrderId =
                responseData.exchangeOrderId ||
                responseData.exchange_order_id ||
                responseData.data?.exchangeOrderId ||
                responseData.data?.exchange_order_id ||
                null;

            return {
                success: true,
                orderId: placedOrderId,
                exchangeOrderId: exchangeOrderId,
                message: `TP2 MARKET SELL order placed successfully. Quantity: ${sellQuantity}`,
            };
        } catch (error: any) {
            logger.error(
                `Unexpected error placing TP2 MARKET SELL order for order ${orderId}: ${error.message}`,
                error,
            );
            return {
                success: false,
                message: `Failed to place order: ${error.message}`,
            };
        }
    }
}
