/**
 * Orders Service - Business logic for order operations
 */

import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { SupabaseService } from './supabase.service.js';
import { logger } from '../utils/logger.js';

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
    constructor(private readonly supabaseService: SupabaseService) {}

    /**
     * Fetch orders from trade_orders database table
     */
    async getOrders(): Promise<OrdersSummary> {
        logger.info('Fetching orders from trade_orders table...');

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

            // Fetch orders from trade_orders table, filtering for BUY orders
            const { data, error } = await client
                .from('trade_orders')
                .select('*')
                .eq('transaction_type', 'BUY')
                .order('id', { ascending: false });

            if (error) {
                logger.error(
                    `Database error fetching orders: ${error.message}`,
                );
                throw new HttpException(
                    `Database error: ${error.message}`,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            const tradeOrders: TradeOrder[] = data || [];

            logger.info(
                `Fetched ${tradeOrders.length} BUY orders from trade_orders table`,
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
                `Successfully fetched ${tradeOrders.length} BUY orders from database`,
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
}
