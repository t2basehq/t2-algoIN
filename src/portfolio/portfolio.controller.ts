/**
 * Portfolio API Controller
 */

import { Controller, Get, HttpException, HttpStatus, Logger, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiOkResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { PortfolioService } from '../services/portfolio.service.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';
import { SupabaseService } from '../services/supabase.service.js';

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
    notification?: any;
}

interface PortfolioErrorResponseDto {
    success: boolean;
    error: {
        message: string;
        stack?: string;
    };
    timestamp: string;
    notification?: any;
}

@ApiTags('Portfolio')
@Controller('api/v1/portfolio')
export class PortfolioController {
    private readonly logger = new Logger(PortfolioController.name);
    
    constructor(
        private readonly portfolioService: PortfolioService,
        private readonly supabaseService: SupabaseService,
    ) {}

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
    async getPositions(
        @Req() request: Request,
    ): Promise<PortfolioResponseDto | PortfolioErrorResponseDto> {
        // Extract user ID if available (from optional auth)
        const userId = (request as any).userId || (request as any).user?.id;
        
        try {
            const data = await this.portfolioService.getPositions();
            return {
                success: true,
                data,
                timestamp: new Date().toISOString(),
            };
        } catch (error: any) {
            // Check if it's a 401 authentication error from DhanHQ
            const isAuthError =
                error.status === HttpStatus.BAD_GATEWAY &&
                error.message &&
                (error.message.includes('Invalid_Authentication') ||
                    error.message.includes('DH-901') ||
                    error.message.includes(
                        'Client ID or user generated access token is invalid or expired',
                    ));

            let createdNotification = null;
            if (isAuthError && userId) {
                // Create notification for the user
                try {
                    createdNotification =
                        await this.supabaseService.createNotification(userId, {
                            message:
                                'Your DhanHQ access token is invalid or expired. Please update your credentials in the profile settings.',
                            type: 'error',
                            title: 'DhanHQ Authentication Error',
                            metadata: {
                                source: 'portfolio',
                                action: 'token_expired',
                                errorCode: 'DH-901',
                                timestamp: new Date().toISOString(),
                                redirectRoute: '/profile', // Store redirect route in metadata
                            },
                        });

                    if (createdNotification) {
                        this.logger.log(
                            `Notification created for user ${userId} due to DhanHQ auth error`,
                        );
                    }
                } catch (notifError) {
                    this.logger.error(
                        'Failed to create notification for auth error:',
                        notifError,
                    );
                }
            }

            // Re-throw the error with notification if it's an auth error
            if (isAuthError) {
                // Always include notification in response for auth errors
                // Include the notification ID if it was created in the database
                const errorResponse: PortfolioErrorResponseDto = {
                    success: false,
                    error: {
                        message: error.message,
                        stack: error.stack,
                    },
                    timestamp: new Date().toISOString(),
                    notification: {
                        id: createdNotification?.id,
                        message:
                            'Your DhanHQ access token is invalid or expired. Please update your credentials in the profile settings.',
                        type: 'error',
                        title: 'DhanHQ Authentication Error',
                        created_at: createdNotification?.created_at || new Date().toISOString(),
                        redirectRoute: '/profile', // Redirect to profile page to update credentials
                    },
                };
                
                throw new HttpException(
                    errorResponse,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            // Re-throw original error if not auth error
            throw error;
        }
    }
}

/**
 * Additional Portfolio Controller for /api/v1/positions alias
 * This handles requests to /api/v1/positions (without /portfolio)
 */
@ApiTags('Portfolio')
@Controller('api/v1')
export class PositionsController {
    private readonly logger = new Logger(PositionsController.name);
    
    constructor(
        private readonly portfolioService: PortfolioService,
        private readonly supabaseService: SupabaseService,
    ) {}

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
    async getPositions(
        @Req() request: Request,
    ): Promise<PortfolioResponseDto | PortfolioErrorResponseDto> {
        // Extract user ID if available (from optional auth)
        const userId = (request as any).userId || (request as any).user?.id;
        
        try {
            const data = await this.portfolioService.getPositions();
            return {
                success: true,
                data,
                timestamp: new Date().toISOString(),
            };
        } catch (error: any) {
            // Check if it's a 401 authentication error from DhanHQ
            const isAuthError =
                error.status === HttpStatus.BAD_GATEWAY &&
                error.message &&
                (error.message.includes('Invalid_Authentication') ||
                    error.message.includes('DH-901') ||
                    error.message.includes(
                        'Client ID or user generated access token is invalid or expired',
                    ));

            let createdNotification = null;
            if (isAuthError && userId) {
                // Create notification for the user
                try {
                    createdNotification =
                        await this.supabaseService.createNotification(userId, {
                            message:
                                'Your DhanHQ access token is invalid or expired. Please update your credentials in the profile settings.',
                            type: 'error',
                            title: 'DhanHQ Authentication Error',
                            metadata: {
                                source: 'portfolio',
                                action: 'token_expired',
                                errorCode: 'DH-901',
                                timestamp: new Date().toISOString(),
                                redirectRoute: '/profile', // Store redirect route in metadata
                            },
                        });

                    if (createdNotification) {
                        this.logger.log(
                            `Notification created for user ${userId} due to DhanHQ auth error`,
                        );
                    }
                } catch (notifError) {
                    this.logger.error(
                        'Failed to create notification for auth error:',
                        notifError,
                    );
                }
            }

            // Re-throw the error with notification if it's an auth error
            if (isAuthError) {
                // Always include notification in response for auth errors
                // Include the notification ID if it was created in the database
                const errorResponse: PortfolioErrorResponseDto = {
                    success: false,
                    error: {
                        message: error.message,
                        stack: error.stack,
                    },
                    timestamp: new Date().toISOString(),
                    notification: {
                        id: createdNotification?.id,
                        message:
                            'Your DhanHQ access token is invalid or expired. Please update your credentials in the profile settings.',
                        type: 'error',
                        title: 'DhanHQ Authentication Error',
                        created_at: createdNotification?.created_at || new Date().toISOString(),
                        redirectRoute: '/profile', // Redirect to profile page to update credentials
                    },
                };
                
                throw new HttpException(
                    errorResponse,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            // Re-throw original error if not auth error
            throw error;
        }
    }
}
