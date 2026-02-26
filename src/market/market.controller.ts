/**
 * Market API Controller v1
 */

import { Controller, Get, Post, Body, Param, UseGuards, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiOkResponse,
    ApiParam,
    ApiBody,
    ApiBearerAuth,
    ApiQuery,
} from '@nestjs/swagger';
import { MarketService } from '../services/market.service.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';
import {
    MarketStatusResponseDto,
    MarketTimeResponseDto,
} from '../common/dto/market-status.dto.js';
import {
    SearchInstrumentsRequestDto,
    SearchInstrumentsResponseDto,
} from '../common/dto/instrument-search.dto.js';
import { getPrimaryInstrument } from '../common/constants/instruments.constants.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';
import { SupabaseService } from '../services/supabase.service.js';

import { DhanHistoricalService } from '../services/dhan-historical.service.js';
import { IntradayHistoricalRequestDto } from '../common/dto/intraday-historical-request.dto.js';

@ApiTags('Market')
@Controller('api/v1/market')
export class MarketController {
    constructor(
        private readonly marketService: MarketService,
        private readonly supabaseService: SupabaseService,
        private readonly dhanHistoricalService: DhanHistoricalService,
    ) { }

    @Get('test')
    test() {
        return { status: 'ok', message: 'Market controller is working' };
    }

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
                isPreMarket: status.isPreMarket,
                timeUntilChange,
            },
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * POST /api/v1/market/instruments/:exchangeSegment
     * Search and filter instruments from DhanHQ
     */
    @Post('instruments/:exchangeSegment')
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
    @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
    @CacheTTL(300) // Cache for 5 minutes (instrument list doesn't change frequently)
    @ApiOperation({
        summary: 'Search instruments',
        description:
            "Fetches instruments from DhanHQ for the specified exchange segment and filters them based on the provided criteria (symbol, name, securityId, tradingSymbol, displayname). Uses the authenticated user's DhanHQ access token from their profile.",
    })
    @ApiParam({
        name: 'exchangeSegment',
        description:
            'Exchange segment (e.g., MCX_COM, NSE_EQ, NSE_FNO, BSE_EQ)',
        example: 'MCX_COM',
    })
    @ApiBody({
        type: SearchInstrumentsRequestDto,
        description: 'Filter criteria for instruments',
    })
    @ApiOkResponse({
        description: 'Instruments retrieved and filtered successfully',
        type: SearchInstrumentsResponseDto,
    })
    @ApiResponse({
        status: 400,
        description:
            'Invalid request parameters or DhanHQ access token not found',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    @ApiResponse({
        status: 502,
        description: 'DhanHQ API error',
    })
    @ApiResponse({
        status: 429,
        description: 'Too many requests - Rate limit exceeded',
    })
    async searchInstruments(
        @CurrentUserId() userId: string,
        @Param('exchangeSegment') exchangeSegment: string,
        @Body() filters: SearchInstrumentsRequestDto,
    ): Promise<SearchInstrumentsResponseDto> {
        const instruments = await this.marketService.searchInstruments(
            userId,
            exchangeSegment,
            filters,
        );

        return {
            success: true,
            data: instruments,
            count: instruments.length,
            exchangeSegment,
            filters,
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * GET /api/v1/market/symbols
     * Search symbols from the database
     */
    @Get('symbols')
    @Throttle({ default: { limit: 120, ttl: 60000 } }) // 120 requests per minute
    @CacheTTL(60) // Cache for 60 seconds
    @ApiOperation({
        summary: 'Search symbols in database',
        description: 'Returns symbols from the Supabase database. If query provided, searches by symbol name. Otherwise returns active symbols.',
    })
    @ApiQuery({
        name: 'q',
        required: false,
        type: String,
        description: 'Search query for symbol name',
    })
    @ApiOkResponse({
        description: 'Symbols retrieved successfully',
    })
    @ApiResponse({
        status: 429,
        description: 'Too many requests - Rate limit exceeded',
    })
    async searchSymbols(@Query('q') query?: string) {
        const symbols = await this.supabaseService.searchSymbols(query);

        return {
            success: true,
            data: symbols,
            count: symbols.length,
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * GET /api/v1/market/primary-instrument
     * Get the primary instrument configuration
     */
    @Get('primary-instrument')
    @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
    @CacheTTL(300) // Cache for 5 minutes
    @ApiOperation({
        summary: 'Get primary instrument',
        description:
            'Returns the primary instrument configuration from the backend constants. This is the single source of truth for the instrument being tracked.',
    })
    @ApiOkResponse({
        description: 'Primary instrument retrieved successfully',
    })
    getPrimaryInstrument() {
        const primaryInstrument = getPrimaryInstrument();

        return {
            success: true,
            data: primaryInstrument,
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * POST /api/v1/market/historical/intraday/:sessionId
     * Fetch and store intraday historical data from Dhan
     */
    @Post('historical/intraday/:sessionId')
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
    @Throttle({ default: { limit: 10, ttl: 60000 } }) // Limit to 10 requests per minute
    @ApiOperation({
        summary: 'Fetch and store intraday historical data',
        description:
            'Fetches historical candles from Dhan API for the symbol linked to the session and stores them in the database.',
    })
    @ApiParam({
        name: 'sessionId',
        description: 'The ID of the trading session',
    })
    @ApiBody({
        type: IntradayHistoricalRequestDto,
    })
    @ApiOkResponse({
        description: 'Historical data fetched and stored successfully',
    })
    async fetchIntradayHistorical(
        @CurrentUserId() userId: string,
        @Param('sessionId') sessionId: string,
        @Body() body: IntradayHistoricalRequestDto,
    ) {
        return await this.dhanHistoricalService.fetchAndStoreIntradayData(
            userId,
            sessionId,
            body.interval,
        );
    }
}
