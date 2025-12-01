/**
 * Portfolio Service - Business logic for portfolio operations
 */

import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { config } from '../config/config.js';
import { logger } from '../utils/logger.js';

interface DhanPosition {
    dhanClientId?: string;
    securityId: string;
    tradingsymbol?: string;
    tradingSymbol?: string;
    exchange?: string;
    exchangeSegment?: string;
    productType: string;
    positionType?: string;
    quantity: number;
    averagePrice?: number;
    buyAvg?: number;
    lastPrice?: number;
    pnl?: number;
    pnlPercentage?: number;
    ltp?: number;
    costPrice?: number;
    [key: string]: any; // Allow additional fields
}

// DhanHQ API can return either an array directly or an object with data property
type DhanPositionsResponse =
    | DhanPosition[]
    | {
          data?: DhanPosition[];
          message?: string;
          status?: string;
      };

export interface PortfolioSummary {
    totalValue: number;
    totalPnl: number;
    totalPnlPercentage: number;
    positionsCount: number;
    positions: Array<{
        // Core identification fields
        dhanClientId?: string;
        securityId: string;
        symbol: string;
        tradingsymbol?: string;
        tradingSymbol?: string;
        exchange: string;
        exchangeSegment?: string;
        productType: string;
        positionType?: string;
        // Quantity and pricing
        quantity: number;
        averagePrice: number;
        buyAvg?: number;
        costPrice?: number;
        lastPrice: number;
        ltp?: number;
        // Calculated values
        currentValue: number;
        pnl: number;
        pnlPercentage: number;
        // Additional fields from API
        [key: string]: any;
    }>;
}

@Injectable()
export class PortfolioService {
    private dhanConfig = config.dhan;

    /**
     * Fetch positions from DhanHQ API
     */
    async getPositions(): Promise<PortfolioSummary> {
        logger.info('Fetching portfolio positions from DhanHQ API...');

        if (!this.dhanConfig.accessToken) {
            logger.error(
                'DhanHQ access token not configured. Please set DHANHQ_ACCESS_TOKEN environment variable.',
            );
            throw new HttpException(
                'DhanHQ access token not configured. Please set DHANHQ_ACCESS_TOKEN environment variable.',
                HttpStatus.SERVICE_UNAVAILABLE,
            );
        }

        try {
            const apiUrl = `${this.dhanConfig.baseUrl}/v2/positions`;
            logger.info(`Calling DhanHQ API: ${apiUrl}`);

            const response = await fetch(apiUrl, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'access-token': this.dhanConfig.accessToken,
                },
            });

            logger.info(`DhanHQ API response status: ${response.status}`);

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

            const responseData: DhanPositionsResponse = await response.json();

            // Log complete response
            logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            logger.info('DhanHQ API Complete Response:');
            logger.info(JSON.stringify(responseData, null, 2));
            logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

            // Handle API error responses (if response is an object with status/message)
            if (
                !Array.isArray(responseData) &&
                (responseData.status === 'error' || responseData.message)
            ) {
                logger.error(
                    `DhanHQ API returned error: ${responseData.message || 'Unknown error'}`,
                );
                throw new HttpException(
                    `DhanHQ API error: ${responseData.message || 'Unknown error'}`,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            // Extract positions array - DhanHQ returns either array directly or object with data property
            const positions: DhanPosition[] = Array.isArray(responseData)
                ? responseData
                : responseData.data || [];
            logger.info(`Processing ${positions.length} positions`);

            // Calculate portfolio summary - use correct field mappings
            const totalValue = positions.reduce((sum, pos) => {
                const ltp = pos.lastPrice || pos.ltp || 0;
                const qty = pos.quantity || 0;
                return sum + qty * ltp;
            }, 0);

            const totalPnl = positions.reduce(
                (sum, pos) => sum + (pos.pnl || 0),
                0,
            );

            const totalCost = positions.reduce((sum, pos) => {
                const avgPrice =
                    pos.averagePrice || pos.buyAvg || pos.costPrice || 0;
                const qty = pos.quantity || 0;
                return sum + qty * avgPrice;
            }, 0);

            const totalPnlPercentage =
                totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;

            // Format positions - include all available fields from DhanHQ API
            const formattedPositions = positions.map((pos) => {
                const symbol = pos.tradingsymbol || pos.tradingSymbol || '';
                const exchange = pos.exchange || pos.exchangeSegment || '';
                const avgPrice =
                    pos.averagePrice || pos.buyAvg || pos.costPrice || 0;
                const ltp = pos.lastPrice || pos.ltp || 0;
                const quantity = pos.quantity || 0;
                const pnl = pos.pnl || 0;
                const pnlPercent = pos.pnlPercentage || 0;

                // Return all available fields from the API response
                return {
                    // Core identification
                    dhanClientId: pos.dhanClientId,
                    securityId: pos.securityId,
                    symbol,
                    tradingsymbol: pos.tradingsymbol,
                    tradingSymbol: pos.tradingSymbol,
                    exchange,
                    exchangeSegment: pos.exchangeSegment,
                    productType: pos.productType,
                    positionType: pos.positionType,
                    // Quantity and pricing
                    quantity,
                    averagePrice: avgPrice,
                    buyAvg: pos.buyAvg,
                    costPrice: pos.costPrice,
                    lastPrice: ltp,
                    ltp: pos.ltp,
                    // Calculated values
                    currentValue: quantity * ltp,
                    pnl,
                    pnlPercentage: pnlPercent,
                    // Include any additional fields from the API
                    ...Object.keys(pos).reduce((acc, key) => {
                        // Only include fields that aren't already mapped
                        const mappedKeys = [
                            'dhanClientId',
                            'securityId',
                            'tradingsymbol',
                            'tradingSymbol',
                            'exchange',
                            'exchangeSegment',
                            'productType',
                            'positionType',
                            'quantity',
                            'averagePrice',
                            'buyAvg',
                            'costPrice',
                            'lastPrice',
                            'ltp',
                            'pnl',
                            'pnlPercentage',
                        ];
                        if (!mappedKeys.includes(key)) {
                            acc[key] = pos[key];
                        }
                        return acc;
                    }, {} as any),
                };
            });

            const summary = {
                totalValue,
                totalPnl,
                totalPnlPercentage,
                positionsCount: positions.length,
                positions: formattedPositions,
            };

            logger.info(
                `Portfolio summary: Total Value: ₹${totalValue.toFixed(2)}, P&L: ₹${totalPnl.toFixed(2)} (${totalPnlPercentage.toFixed(2)}%), Positions: ${positions.length}`,
            );

            return summary;
        } catch (error: any) {
            if (error instanceof HttpException) {
                logger.error(`Portfolio fetch error: ${error.message}`);
                throw error;
            }

            logger.error(
                `Unexpected error fetching positions: ${error.message}`,
                error,
            );
            throw new HttpException(
                `Failed to fetch positions: ${error.message}`,
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }
}
