/**
 * Portfolio API Controller
 */

import { Controller, Get, HttpException, HttpStatus, Logger, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiOkResponse,
    ApiBearerAuth,
} from '@nestjs/swagger';
import { PortfolioService } from '../services/portfolio.service.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';
import { SupabaseService } from '../services/supabase.service.js';
import { HealthService } from '../services/health.service.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';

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
@UseGuards(SupabaseAuthGuard)
@ApiBearerAuth()
export class PortfolioController {
    private readonly logger = new Logger(PortfolioController.name);
    
    constructor(
        private readonly portfolioService: PortfolioService,
        private readonly supabaseService: SupabaseService,
        private readonly healthService: HealthService,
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
            'Returns the current portfolio positions from DhanHQ API including total value, P&L, and individual positions. Uses the authenticated user\'s DhanHQ access token from their profile.',
    })
    @ApiOkResponse({
        description: 'Portfolio positions retrieved successfully',
        type: Object,
    })
    @ApiResponse({
        status: 400,
        description: 'DhanHQ access token not found in user profile',
    })
    @ApiResponse({
        status: 502,
        description: 'DhanHQ API error',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    async getPositions(
        @CurrentUserId() userId: string,
    ): Promise<PortfolioResponseDto | PortfolioErrorResponseDto> {
        try {
            const data = await this.portfolioService.getPositions(userId);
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
                // Check if notification already exists before creating a new one
                const tokenExpiredMessage =
                    'Your DhanHQ access token is invalid or expired. Please update your credentials in the profile settings.';
                
                try {
                    const hasExistingNotification =
                        await this.supabaseService.hasTokenExpiredNotification(
                            userId,
                            tokenExpiredMessage,
                        );

                    if (!hasExistingNotification) {
                        // Create notification for the user only if it doesn't already exist
                        createdNotification =
                            await this.supabaseService.createNotification(
                                userId,
                                {
                                    message: tokenExpiredMessage,
                                    type: 'error',
                                    title: 'DhanHQ Authentication Error',
                                    metadata: {
                                        source: 'portfolio',
                                        action: 'token_expired',
                                        errorCode: 'DH-901',
                                        timestamp: new Date().toISOString(),
                                        redirectRoute: '/profile', // Store redirect route in metadata
                                    },
                                },
                            );

                        if (createdNotification) {
                            this.logger.log(
                                `Notification created for user ${userId} due to DhanHQ auth error`,
                            );
                            // Update health service after successful notification creation
                            this.healthService.updateNotificationSuccess();
                        }
                    } else {
                        this.logger.debug(
                            `Token expired notification already exists for user ${userId}, skipping duplicate creation`,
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
@UseGuards(SupabaseAuthGuard)
@ApiBearerAuth()
export class PositionsController {
    private readonly logger = new Logger(PositionsController.name);
    
    constructor(
        private readonly portfolioService: PortfolioService,
        private readonly supabaseService: SupabaseService,
        private readonly healthService: HealthService,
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
            'Alias endpoint for /api/v1/portfolio/positions. Returns the current portfolio positions from DhanHQ API. Uses the authenticated user\'s DhanHQ access token from their profile.',
    })
    @ApiOkResponse({
        description: 'Portfolio positions retrieved successfully',
        type: Object,
    })
    @ApiResponse({
        status: 400,
        description: 'DhanHQ access token not found in user profile',
    })
    @ApiResponse({
        status: 502,
        description: 'DhanHQ API error',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    async getPositions(
        @CurrentUserId() userId: string,
    ): Promise<PortfolioResponseDto | PortfolioErrorResponseDto> {
        try {
            const data = await this.portfolioService.getPositions(userId);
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
                // Check if notification already exists before creating a new one
                const tokenExpiredMessage =
                    'Your DhanHQ access token is invalid or expired. Please update your credentials in the profile settings.';
                
                try {
                    const hasExistingNotification =
                        await this.supabaseService.hasTokenExpiredNotification(
                            userId,
                            tokenExpiredMessage,
                        );

                    if (!hasExistingNotification) {
                        // Create notification for the user only if it doesn't already exist
                        createdNotification =
                            await this.supabaseService.createNotification(
                                userId,
                                {
                                    message: tokenExpiredMessage,
                                    type: 'error',
                                    title: 'DhanHQ Authentication Error',
                                    metadata: {
                                        source: 'portfolio',
                                        action: 'token_expired',
                                        errorCode: 'DH-901',
                                        timestamp: new Date().toISOString(),
                                        redirectRoute: '/profile', // Store redirect route in metadata
                                    },
                                },
                            );

                        if (createdNotification) {
                            this.logger.log(
                                `Notification created for user ${userId} due to DhanHQ auth error`,
                            );
                            // Update health service after successful notification creation
                            this.healthService.updateNotificationSuccess();
                        }
                    } else {
                        this.logger.debug(
                            `Token expired notification already exists for user ${userId}, skipping duplicate creation`,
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
