/**
 * Market API Controller v1
 */

import { Controller, Get } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiOkResponse,
} from '@nestjs/swagger';
import { MarketService } from '../services/market.service.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';
import {
    MarketStatusResponseDto,
    MarketTimeResponseDto,
} from '../common/dto/market-status.dto.js';

@ApiTags('Market')
@Controller('api/v1/market')
export class MarketController {
    constructor(private readonly marketService: MarketService) {}

    /**
     * GET /api/v1/market/status
     * Get current market status
     */
    @Get('status')
    @Throttle({ default: { limit: 180, ttl: 60000 } }) // 180 requests per minute
    @CacheTTL(30) // Cache for 30 seconds
    @ApiOperation({
        summary: 'Get market status',
        description:
            'Returns the current market status including exchange information, timezone, market hours, and whether the market is currently open.',
    })
    @ApiOkResponse({
        description: 'Market status retrieved successfully',
        type: MarketStatusResponseDto,
    })
    @ApiResponse({
        status: 429,
        description: 'Too many requests - Rate limit exceeded',
    })
    getStatus(): MarketStatusResponseDto {
        const status = this.marketService.getMarketStatus();
        return {
            success: true,
            data: status,
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * GET /api/v1/market/time
     * Get current market time
     */
    @Get('time')
    @Throttle({ default: { limit: 180, ttl: 60000 } }) // 180 requests per minute
    @CacheTTL(5) // Cache for 5 seconds (time updates frequently)
    @ApiOperation({
        summary: 'Get market time',
        description:
            'Returns the current market time in both ISO and IST formats, market open status, and time until the next market change (open/close).',
    })
    @ApiOkResponse({
        description: 'Market time retrieved successfully',
        type: MarketTimeResponseDto,
    })
    @ApiResponse({
        status: 429,
        description: 'Too many requests - Rate limit exceeded',
    })
    getTime(): MarketTimeResponseDto {
        const status = this.marketService.getMarketStatus();
        const timeUntilChange = this.marketService.getTimeUntilMarketChange();

        return {
            success: true,
            data: {
                currentTime: status.currentTime,
                istTime: status.istTime,
                isMarketOpen: status.isOpen,
                timeUntilChange,
            },
            timestamp: new Date().toISOString(),
        };
    }
}
