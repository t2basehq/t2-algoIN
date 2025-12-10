/**
 * Orders API Controller
 */

import { Controller, Get, Post, Patch, Body, Param } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiOkResponse,
    ApiBearerAuth,
} from '@nestjs/swagger';
import { OrdersService } from '../services/orders.service.js';
import { OrdersPollingService } from '../services/orders-polling.service.js';
import { MarketFeedWorkerService } from '../services/market-feed-worker.service.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';
import { UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';

interface OrdersResponseDto {
    success: boolean;
    data: {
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
            [key: string]: any;
        }>;
    };
    timestamp: string;
}

@ApiTags('Orders')
@Controller('api/v1/orders')
export class OrdersController {
    constructor(
        private readonly ordersService: OrdersService,
        private readonly ordersPollingService: OrdersPollingService,
        private readonly marketFeedWorkerService: MarketFeedWorkerService,
    ) {}

    /**
     * GET /api/v1/orders
     * Get current orders from DhanHQ API
     */
    @Get()
    @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
    @CacheTTL(10) // Cache for 10 seconds
    @ApiOperation({
        summary: 'Get orders',
        description:
            "Returns the current day's orders from the database including all order details and statuses. Only returns orders created today.",
    })
    @ApiOkResponse({
        description: 'Orders retrieved successfully',
        type: Object,
    })
    @ApiResponse({
        status: 502,
        description: 'DhanHQ API error',
    })
    @ApiResponse({
        status: 503,
        description: 'DhanHQ access token not configured',
    })
    async getOrders(): Promise<OrdersResponseDto> {
        const data = await this.ordersService.getOrders();
        return {
            success: true,
            data,
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * POST /api/v1/orders/sync
     * Fetch orders from DhanHQ API and save BUY orders to trade_orders table
     */
    @Post('sync')
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
    @Throttle({ default: { limit: 10, ttl: 60000 } }) // 10 requests per minute
    @ApiOperation({
        summary: 'Sync orders from DhanHQ',
        description:
            'Fetches orders from DhanHQ API, filters BUY orders, and saves/updates them in the trade_orders table.',
    })
    @ApiOkResponse({
        description: 'Orders synced successfully',
        type: Object,
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Invalid or missing authentication token',
    })
    @ApiResponse({
        status: 400,
        description: 'DhanHQ access token not found in profile',
    })
    @ApiResponse({
        status: 502,
        description: 'DhanHQ API error',
    })
    async syncOrders(@CurrentUserId() userId: string): Promise<{
        success: boolean;
        data: {
            totalFetched: number;
            buyOrdersCount: number;
            savedCount: number;
            updatedCount: number;
        };
        message: string;
        timestamp: string;
    }> {
        const result = await this.ordersService.syncOrdersFromDhan(userId);

        // Start polling for this user after sync
        this.ordersPollingService.startPollingForUser(userId);

        return {
            success: true,
            data: result,
            message: `Successfully synced ${result.buyOrdersCount} BUY orders. ${result.savedCount} new orders saved, ${result.updatedCount} orders updated.`,
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * PATCH /api/v1/orders/:orderId
     * Update swing data for a specific order
     */
    @Patch(':orderId')
    @Throttle({ default: { limit: 30, ttl: 60000 } }) // 30 requests per minute
    @ApiOperation({
        summary: 'Update order swing data',
        description:
            'Updates the swing 1, swing 2, and is_s2 data for a specific order.',
    })
    @ApiOkResponse({
        description: 'Order updated successfully',
        type: Object,
    })
    @ApiResponse({
        status: 404,
        description: 'Order not found',
    })
    @ApiResponse({
        status: 400,
        description: 'Invalid request data',
    })
    async updateOrderSwingData(
        @Param('orderId') orderId: string,
        @Body()
        updateData: {
            s1_sp_data?: number | string;
            s2_sp_data?: number | string;
            is_s2?: boolean;
        },
    ): Promise<{
        success: boolean;
        message: string;
        timestamp: string;
    }> {
        await this.ordersService.updateOrderSwingData(orderId, updateData);
        return {
            success: true,
            message: 'Order swing data updated successfully',
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * POST /api/v1/orders/:orderId/stop-comparing
     * Stop comparing swing values for a specific order
     */
    @Post(':orderId/stop-comparing')
    @Throttle({ default: { limit: 30, ttl: 60000 } }) // 30 requests per minute
    @ApiOperation({
        summary: 'Stop comparing swing values',
        description:
            'Stops the active comparison of swing values with spot prices for a specific order.',
    })
    @ApiOkResponse({
        description: 'Comparison stopped successfully',
        type: Object,
    })
    @ApiResponse({
        status: 404,
        description: 'Order not found or not being compared',
    })
    async stopComparing(@Param('orderId') orderId: string): Promise<{
        success: boolean;
        message: string;
        timestamp: string;
    }> {
        const stopped = this.marketFeedWorkerService.stopComparing(orderId);

        if (!stopped) {
            return {
                success: false,
                message: 'Order is not currently being compared',
                timestamp: new Date().toISOString(),
            };
        }

        return {
            success: true,
            message: 'Comparison stopped successfully',
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * DELETE /api/v1/orders/:orderId/swing/:swingType
     * Delete swing value and reset corresponding TP hit status
     */
    @Post(':orderId/swing/:swingType/delete')
    @Throttle({ default: { limit: 30, ttl: 60000 } }) // 30 requests per minute
    @ApiOperation({
        summary: 'Delete swing value',
        description:
            'Deletes the specified swing value (s1 or s2) and resets the corresponding TP hit status.',
    })
    @ApiOkResponse({
        description: 'Swing deleted successfully',
        type: Object,
    })
    @ApiResponse({
        status: 404,
        description: 'Order not found',
    })
    @ApiResponse({
        status: 400,
        description: 'Invalid swing type',
    })
    async deleteSwing(
        @Param('orderId') orderId: string,
        @Param('swingType') swingType: string,
    ): Promise<{
        success: boolean;
        message: string;
        timestamp: string;
    }> {
        if (swingType !== 's1' && swingType !== 's2') {
            return {
                success: false,
                message: 'Invalid swing type. Must be "s1" or "s2"',
                timestamp: new Date().toISOString(),
            };
        }

        await this.ordersService.deleteSwingData(
            orderId,
            swingType as 's1' | 's2',
        );
        return {
            success: true,
            message: `Swing ${swingType} deleted successfully`,
            timestamp: new Date().toISOString(),
        };
    }
}
