/**
 * Legacy API Controller - Backward compatibility endpoints
 */

import { Controller, Get, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiOkResponse,
    ApiBearerAuth,
} from '@nestjs/swagger';
import { MarketService } from '../services/market.service.js';
import { CacheService } from '../services/cache.service.js';
import { PortfolioService, PortfolioSummary } from '../services/portfolio.service.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';
import {
    LegacyStatusResponseDto,
    LegacyMarketTimeResponseDto,
    LegacyHealthResponseDto,
} from '../common/dto/legacy.dto.js';

@ApiTags('Legacy')
@Controller('api')
export class ApiController {
    constructor(
        private readonly marketService: MarketService,
        private readonly cacheService: CacheService,
        private readonly portfolioService: PortfolioService,
    ) {}

    /**
     * GET /api/status
     * Legacy status endpoint - uses lenient limiter for frequent checks
     */
    @Get('status')
    @Throttle({ default: { limit: 180, ttl: 60000 } }) // 180 requests per minute
    @CacheTTL(30) // Cache for 30 seconds
    @ApiOperation({
        summary: 'Get API status (Legacy)',
        description:
            'Legacy endpoint for backward compatibility. Returns API status and market information. Use /api/v1/market/status for the new endpoint.',
        deprecated: true,
    })
    @ApiOkResponse({
        description: 'API status retrieved successfully',
        type: LegacyStatusResponseDto,
    })
    @ApiResponse({
        status: 429,
        description: 'Too many requests - Rate limit exceeded',
    })
    getStatus(): LegacyStatusResponseDto {
        const status = this.marketService.getMarketStatus();
        return {
            status: 'running',
            timestamp: new Date().toISOString(),
            timezone: status.timezone,
            market: {
                exchange: status.exchange,
                open: status.marketOpen,
                close: status.marketClose,
            },
        };
    }

    /**
     * GET /api/market-time
     * Legacy market time endpoint - uses lenient limiter for frequent updates
     */
    @Get('market-time')
    @Throttle({ default: { limit: 180, ttl: 60000 } }) // 180 requests per minute
    @CacheTTL(5) // Cache for 5 seconds
    @ApiOperation({
        summary: 'Get market time (Legacy)',
        description:
            'Legacy endpoint for backward compatibility. Returns current market time and hours. Use /api/v1/market/time for the new endpoint.',
        deprecated: true,
    })
    @ApiOkResponse({
        description: 'Market time retrieved successfully',
        type: LegacyMarketTimeResponseDto,
    })
    @ApiResponse({
        status: 429,
        description: 'Too many requests - Rate limit exceeded',
    })
    getMarketTime(): LegacyMarketTimeResponseDto {
        const status = this.marketService.getMarketStatus();
        return {
            currentTime: status.currentTime,
            istTime: status.istTime,
            isMarketOpen: status.isOpen,
            isPreMarket: status.isPreMarket,
            marketHours: {
                open: status.marketOpen,
                close: status.marketClose,
            },
        };
    }

    /**
     * GET /api/health
     * Legacy health check
     */
    @Get('health')
    @ApiOperation({
        summary: 'Health check (Legacy)',
        description:
            'Legacy health check endpoint for backward compatibility. Use /api/v1/system/health or /health for the new endpoints.',
        deprecated: true,
    })
    @ApiOkResponse({
        description: 'System is healthy',
        type: LegacyHealthResponseDto,
    })
    getHealth(): LegacyHealthResponseDto {
        return {
            status: 'healthy',
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
        };
    }

    /**
     * GET /api/portfolio
     * Legacy portfolio endpoint - uses lenient limiter for frequent updates
     */
    @Get('portfolio')
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
    @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
    @CacheTTL(10) // Cache for 10 seconds
    @ApiOperation({
        summary: 'Get portfolio positions (Legacy)',
        description:
            'Legacy endpoint for backward compatibility. Returns current portfolio positions using the authenticated user\'s DhanHQ access token. Use /api/v1/portfolio/positions for the new endpoint.',
        deprecated: true,
    })
    @ApiOkResponse({
        description: 'Portfolio positions retrieved successfully',
    })
    @ApiResponse({
        status: 400,
        description: 'DhanHQ access token not found in user profile',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    @ApiResponse({
        status: 429,
        description: 'Too many requests - Rate limit exceeded',
    })
    async getPortfolio(@CurrentUserId() userId: string): Promise<{ portfolio: PortfolioSummary; timestamp: string }> {
        const data = await this.portfolioService.getPositions(userId);
        return {
            portfolio: data,
            timestamp: new Date().toISOString(),
        };
    }
}
