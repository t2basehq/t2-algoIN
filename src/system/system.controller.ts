/**
 * System API Controller v1
 */

import {
    Controller,
    Get,
    Post,
    UseGuards,
    Logger,
    Header,
    Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiOkResponse,
    ApiBearerAuth,
} from '@nestjs/swagger';
import { CacheService } from '../services/cache.service.js';
import { DhanHQWebSocketService } from '../services/dhanhq-websocket.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { HealthService } from '../services/health.service.js';
import { MarketService } from '../services/market.service.js';
import { TelegramNotificationService } from '../services/telegram-notification.service.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';
import {
    HealthResponseDto,
    SystemStatsResponseDto,
    SystemHealthResponseDto,
    WebSocketStatusResponseDto,
    WorkersStatusResponseDto,
} from '../common/dto/system.dto.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';

@ApiTags('System')
@Controller('api/v1/system')
export class SystemController {
    private readonly logger = new Logger(SystemController.name);

    constructor(
        private readonly cacheService: CacheService,
        private readonly dhanWebSocketService: DhanHQWebSocketService,
        private readonly supabaseService: SupabaseService,
        private readonly healthService: HealthService,
        private readonly marketService: MarketService,
        private readonly telegramNotificationService: TelegramNotificationService,
    ) {}

    /**
     * GET /api/v1/system/health
     * Overall system health rollup endpoint
     */
    @Get('health')
    @CacheTTL(12) // Cache for 12 seconds
    @ApiOperation({
        summary: 'Get overall system health',
        description:
            'Returns the overall health status of the system including all services. Cached for 10-15s.',
    })
    @ApiOkResponse({
        description: 'System health retrieved successfully',
        type: SystemHealthResponseDto,
    })
    @Header('X-Cache', 'miss')
    async getHealth(): Promise<SystemHealthResponseDto> {
        const health = await this.healthService.getSystemHealth();
        return health;
    }

    /**
     * GET /api/v1/system/stats
     * Get system statistics
     */
    @Get('stats')
    @ApiOperation({
        summary: 'Get system statistics',
        description:
            'Returns detailed system statistics including cache performance metrics and process information (uptime, memory, CPU usage).',
    })
    @ApiOkResponse({
        description: 'System statistics retrieved successfully',
        type: SystemStatsResponseDto,
    })
    getStats(): SystemStatsResponseDto {
        const cacheStats = this.cacheService.getStats();
        const wsStatus = this.dhanWebSocketService.getConnectionStatus();

        return {
            success: true,
            data: {
                cache: cacheStats,
                websocket: {
                    connected: wsStatus.connected,
                    subscribedCount: wsStatus.subscribedCount,
                },
                process: {
                    uptime: process.uptime(),
                    memory: process.memoryUsage(),
                    cpu: process.cpuUsage(),
                },
            },
            timestamp: new Date().toISOString(),
        };
    }

    /**
     * GET /api/v1/system/websocket/status
     * Get WebSocket connection status (Market Data)
     */
    @Get('websocket/status')
    @CacheTTL(5) // Cache for 5 seconds
    @ApiOperation({
        summary: 'Get WebSocket connection status',
        description:
            'Returns the current status of the DhanHQ WebSocket connection including last tick, reconnects, and health status.',
    })
    @ApiOkResponse({
        description: 'WebSocket status retrieved successfully',
        type: WebSocketStatusResponseDto,
    })
    getWebSocketStatus(): WebSocketStatusResponseDto {
        const metrics = this.dhanWebSocketService.getHealthMetrics();
        const marketStatus = this.marketService.getMarketStatus();

        // Determine status
        let status: 'operational' | 'stale' | 'reconnecting' | 'down' = 'down';
        if (!metrics.connected) {
            status = 'down';
        } else if (metrics.isReconnecting) {
            status = 'reconnecting';
        } else if (marketStatus.isOpen) {
            // Market open - check last tick age
            if (metrics.lastTickAgeSeconds <= 15) {
                status = 'operational';
            } else if (metrics.lastTickAgeSeconds <= 60) {
                status = 'stale';
            } else {
                status = 'down';
            }
        } else {
            // Market closed - any connection is operational
            status = 'operational';
        }

        return {
            connected: metrics.connected,
            lastTickAt: metrics.lastTickAt?.toISOString() ?? null,
            lastTickAgeSeconds: metrics.lastTickAgeSeconds,
            subscribedSymbolsCount: metrics.subscribedSymbolsCount,
            reconnectsLastHour: metrics.reconnectsLastHour,
            status,
        };
    }

    /**
     * POST /api/v1/system/kill
     * Kill all WebSocket and API connections
     */
    @Post('kill')
    @ApiOperation({
        summary: 'Kill all connections',
        description:
            'Disconnects all WebSocket connections and stops all API polling. This is a killswitch to completely stop all data feeds. Authentication is optional - if a token is provided, notifications will be sent to the logged-in user.',
    })
    @ApiOkResponse({
        description: 'All connections killed successfully',
        schema: {
            type: 'object',
            properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                timestamp: { type: 'string' },
                notification: { type: 'object' },
                delay: {
                    type: 'number',
                    description:
                        'Delay in milliseconds for how long the notification should stay visible (default: 10000ms = 10 seconds)',
                },
            },
        },
    })
    async killConnections(@Req() request: Request) {
        try {
            // Disconnect DhanHQ WebSocket
            await this.dhanWebSocketService.disconnect();

            // Extract userId from request if token is provided (optional authentication)
            let userId: string | undefined =
                (request as any).userId || (request as any).user?.id;

            // If not set by guard, try to extract from authorization header
            if (!userId) {
                const authHeader = request.headers.authorization;
                if (authHeader) {
                    try {
                        const token = authHeader.replace('Bearer ', '').trim();
                        const client = this.supabaseService.getClient();
                        if (token && client) {
                            const {
                                data: { user },
                                error,
                            } = await client.auth.getUser(token);
                            if (!error && user) {
                                userId = user.id;
                                this.logger.debug(
                                    `Extracted userId from token: ${userId}`,
                                );
                            } else if (error) {
                                this.logger.debug(
                                    `Token verification failed: ${error.message}`,
                                );
                            }
                        }
                    } catch (error: any) {
                        // Silent fail - token extraction is optional
                        this.logger.debug(
                            `Could not extract userId from token: ${error.message}`,
                        );
                    }
                }
            }

            // Send Telegram notification when system disconnects (if authenticated)
            if (userId) {
                try {
                    await this.telegramNotificationService.sendSystemDisconnectedNotification(
                        userId,
                    );
                    this.logger.log(
                        `Telegram notification sent for system disconnection to user ${userId}`,
                    );
                } catch (telegramError: any) {
                    // Silent error handling - don't fail kill if Telegram fails
                    this.logger.debug(
                        `Failed to send Telegram notification: ${telegramError.message}`,
                    );
                }
            }

            // Get current time in IST format
            const now = new Date();
            const istTime = now.toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata',
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true,
            });

            // Create notification with time included (only if userId is available)
            let notification = null;
            if (userId) {
                notification = await this.supabaseService.createNotification(
                    userId,
                    {
                        message: `System disconnected at ${istTime} IST. All connections have been killed.`,
                        type: 'warning',
                        title: 'System Disconnected',
                        metadata: {
                            source: 'system',
                            action: 'kill',
                            timestamp: now.toISOString(),
                            istTime: istTime,
                            killTime: now.toISOString(),
                        },
                    },
                );

                if (notification) {
                    this.logger.log(
                        `Notification created for user ${userId} after kill at ${istTime}`,
                    );
                    // Update health service after successful notification creation
                    this.healthService.updateNotificationSuccess();
                } else {
                    this.logger.warn(
                        `Failed to create notification for user ${userId} after kill`,
                    );
                }
            } else {
                this.logger.debug(
                    'No user authenticated, skipping notification creation',
                );
            }

            // Return response with notification data and delay
            return {
                success: true,
                message: 'All connections killed successfully',
                timestamp: now.toISOString(),
                notification: notification || null,
                delay: 10000, // 10 seconds in milliseconds
            };
        } catch (error: any) {
            this.logger.error('Failed to kill connections:', error);
            return {
                success: false,
                message: error.message || 'Failed to kill connections',
                timestamp: new Date().toISOString(),
            };
        }
    }

    /**
     * POST /api/v1/system/websocket/connect
     * Manually trigger WebSocket connection (for testing)
     */
    @Post('websocket/connect')
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({
        summary: 'Manually connect WebSocket',
        description:
            "Manually triggers a connection to the DhanHQ WebSocket using the authenticated user's credentials. Useful for testing and debugging.",
    })
    @ApiOkResponse({
        description: 'WebSocket connection initiated',
        schema: {
            type: 'object',
            properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                status: { type: 'object' },
                timestamp: { type: 'string' },
            },
        },
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    async connectWebSocket(@CurrentUserId() userId: string) {
        try {
            const statusBefore =
                this.dhanWebSocketService.getConnectionStatus();
            if (statusBefore.connected) {
                return {
                    success: true,
                    message: 'WebSocket already connected',
                    status: statusBefore,
                    timestamp: new Date().toISOString(),
                };
            }

            await this.dhanWebSocketService.connect(userId);

            // Wait a bit for connection to establish
            await new Promise((resolve) => setTimeout(resolve, 2000));

            const statusAfter = this.dhanWebSocketService.getConnectionStatus();
            return {
                success: true,
                message: statusAfter.connected
                    ? 'WebSocket connection established'
                    : 'WebSocket connection attempt made (check status)',
                status: statusAfter,
                timestamp: new Date().toISOString(),
            };
        } catch (error: any) {
            this.logger.error('Failed to connect WebSocket:', error);
            return {
                success: false,
                message: error.message || 'Failed to connect WebSocket',
                status: this.dhanWebSocketService.getConnectionStatus(),
                timestamp: new Date().toISOString(),
            };
        }
    }

    /**
     * POST /api/v1/system/restart
     * Restart all WebSocket and API connections
     */
    @Post('restart')
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({
        summary: 'Restart all connections',
        description:
            'Reconnects all WebSocket connections and restarts API polling. This restores all data feeds after a kill.',
    })
    @ApiOkResponse({
        description: 'All connections restarted successfully',
        schema: {
            type: 'object',
            properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                timestamp: { type: 'string' },
                notification: { type: 'object' },
                delay: {
                    type: 'number',
                    description:
                        'Delay in milliseconds for how long the notification should stay visible (default: 10000ms = 10 seconds)',
                },
            },
        },
    })
    async restartConnections(@CurrentUserId() userId: string) {
        try {
            // Reconnect DhanHQ WebSocket
            await this.dhanWebSocketService.connect(userId);

            // Send Telegram notification when system restarts
            try {
                await this.telegramNotificationService.sendSystemConnectedNotification(
                    userId,
                );
                this.logger.log(
                    `Telegram notification sent for system restart to user ${userId}`,
                );
            } catch (telegramError: any) {
                // Silent error handling - don't fail restart if Telegram fails
                this.logger.debug(
                    `Failed to send Telegram notification: ${telegramError.message}`,
                );
            }

            // Get current time in IST format
            const now = new Date();
            const istTime = now.toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata',
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true,
            });

            // Create notification with time included
            const notification = await this.supabaseService.createNotification(
                userId,
                {
                    message: `System restarted successfully at ${istTime} IST. All connections have been restored.`,
                    type: 'success',
                    title: 'System Restarted',
                    metadata: {
                        source: 'system',
                        action: 'restart',
                        timestamp: now.toISOString(),
                        istTime: istTime,
                        restartTime: now.toISOString(),
                    },
                },
            );

            if (notification) {
                this.logger.log(
                    `Notification created for user ${userId} after restart at ${istTime}`,
                );
                // Update health service after successful notification creation
                this.healthService.updateNotificationSuccess();
            } else {
                this.logger.warn(
                    `Failed to create notification for user ${userId} after restart`,
                );
            }

            // Return response with notification data and delay
            return {
                success: true,
                message: 'All connections restarted successfully',
                timestamp: now.toISOString(),
                notification: notification || null,
                delay: 10000, // 10 seconds in milliseconds
            };
        } catch (error: any) {
            this.logger.error('Failed to restart connections:', error);
            return {
                success: false,
                message: error.message || 'Failed to restart connections',
                timestamp: new Date().toISOString(),
            };
        }
    }

    /**
     * GET /api/v1/system/workers/status
     * Get background workers status
     */
    @Get('workers/status')
    @CacheTTL(8) // Cache for 8 seconds
    @ApiOperation({
        summary: 'Get workers status',
        description:
            'Returns the status of all background workers including orders polling, market feed, TP engine, and notifications.',
    })
    @ApiOkResponse({
        description: 'Workers status retrieved successfully',
        type: WorkersStatusResponseDto,
    })
    getWorkersStatus(): WorkersStatusResponseDto {
        return this.healthService.getWorkersStatus();
    }
}
