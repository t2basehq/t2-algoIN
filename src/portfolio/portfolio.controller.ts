/**
 * Portfolio API Controller
 */

import { Controller, Get } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiOkResponse,
} from '@nestjs/swagger';
import { PortfolioService } from '../services/portfolio.service.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';

interface PortfolioResponseDto {
    success: boolean;
    data: {
        totalValue: number;
        totalPnl: number;
        totalPnlPercentage: number;
        positionsCount: number;
        positions: Array<{
            symbol: string;
            exchange: string;
            quantity: number;
            averagePrice: number;
            lastPrice: number;
            currentValue: number;
            pnl: number;
            pnlPercentage: number;
        }>;
    };
    timestamp: string;
}

@ApiTags('Portfolio')
@Controller('api/v1/portfolio')
export class PortfolioController {
    constructor(private readonly portfolioService: PortfolioService) {}

    /**
     * GET /api/v1/portfolio/positions
     * Get current portfolio positions
     */
    @Get('positions')
    @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
    @CacheTTL(10) // Cache for 10 seconds
    @ApiOperation({
        summary: 'Get portfolio positions',
        description:
            'Returns the current portfolio positions from DhanHQ API including total value, P&L, and individual positions.',
    })
    @ApiOkResponse({
        description: 'Portfolio positions retrieved successfully',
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
    async getPositions(): Promise<PortfolioResponseDto> {
        const data = await this.portfolioService.getPositions();
        return {
            success: true,
            data,
            timestamp: new Date().toISOString(),
        };
    }
}

/**
 * Additional Portfolio Controller for /api/v1/positions alias
 * This handles requests to /api/v1/positions (without /portfolio)
 */
@ApiTags('Portfolio')
@Controller('api/v1')
export class PositionsController {
    constructor(private readonly portfolioService: PortfolioService) {}

    /**
     * GET /api/v1/positions
     * Alias for /api/v1/portfolio/positions
     * Get current portfolio positions from DhanHQ API
     */
    @Get('positions')
    @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
    @CacheTTL(10) // Cache for 10 seconds
    @ApiOperation({
        summary: 'Get portfolio positions (alias)',
        description:
            'Alias endpoint for /api/v1/portfolio/positions. Returns the current portfolio positions from DhanHQ API.',
    })
    @ApiOkResponse({
        description: 'Portfolio positions retrieved successfully',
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
    async getPositions(): Promise<PortfolioResponseDto> {
        const data = await this.portfolioService.getPositions();
        return {
            success: true,
            data,
            timestamp: new Date().toISOString(),
        };
    }
}
