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
import { MarketFeedWorkerService } from '../services/market-feed-worker.service.js';
import { MarketGateway } from '../websocket/market.gateway.js';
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
        private readonly marketFeedWorkerService: MarketFeedWorkerService,
        private readonly marketGateway: MarketGateway,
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
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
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
    async killConnections(@CurrentUserId() userId: string) {
        try {
            // Disconnect DhanHQ WebSocket
            await this.dhanWebSocketService.disconnect();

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

    /**
     * GET /api/v1/system/tp-engine/status
     * Get TP engine detailed status and diagnostics
     */
    @Get('tp-engine/status')
    @CacheTTL(5) // Cache for 5 seconds
    @ApiOperation({
        summary: 'Get TP engine detailed status',
        description:
            'Returns detailed TP engine diagnostics including active sessions, heartbeat status, and potential issues. Helps diagnose why TP engine might be down.',
    })
    @ApiOkResponse({
        description: 'TP engine status retrieved successfully',
        schema: {
            type: 'object',
            properties: {
                success: { type: 'boolean' },
                data: {
                    type: 'object',
                    properties: {
                        activeSessionsCount: { type: 'number' },
                        workersStatus: { type: 'object' },
                        websocketConnected: { type: 'boolean' },
                        diagnostics: {
                            type: 'object',
                            properties: {
                                hasActiveSessions: { type: 'boolean' },
                                hasRecentHeartbeat: { type: 'boolean' },
                                heartbeatAgeSeconds: { type: 'number' },
                                potentialIssues: {
                                    type: 'array',
                                    items: { type: 'string' },
                                },
                            },
                        },
                    },
                },
                timestamp: { type: 'string' },
            },
        },
    })
    getTpEngineStatus() {
        const workersStatus = this.healthService.getWorkersStatus();
        const tpEngineStatus = workersStatus.tpEngine;
        const activeSessionsCount =
            this.marketFeedWorkerService.getActiveSessionsCount();
        const wsStatus = this.dhanWebSocketService.getConnectionStatus();

        const now = new Date();
        const heartbeatAgeSeconds = tpEngineStatus.lastHeartbeatAt
            ? Math.floor(
                  (now.getTime() -
                      new Date(tpEngineStatus.lastHeartbeatAt).getTime()) /
                      1000,
              )
            : null;

        const hasActiveSessions = activeSessionsCount > 0;
        const hasRecentHeartbeat =
            heartbeatAgeSeconds !== null && heartbeatAgeSeconds <= 60;

        const potentialIssues: string[] = [];

        if (hasActiveSessions) {
            if (!wsStatus.connected) {
                potentialIssues.push(
                    'WebSocket is disconnected - market data not flowing',
                );
            }
            if (heartbeatAgeSeconds === null) {
                potentialIssues.push(
                    'No heartbeat recorded - TP engine never started',
                );
            } else if (heartbeatAgeSeconds > 60) {
                potentialIssues.push(
                    `Last heartbeat was ${heartbeatAgeSeconds} seconds ago (> 60s threshold)`,
                );
                potentialIssues.push(
                    'Market data may not be flowing for monitored instruments',
                );
                potentialIssues.push(
                    'Check if WebSocket is connected and receiving market data',
                );
            }
        } else {
            potentialIssues.push(
                'No active sessions - no orders with swing values to monitor (this is normal if no orders are being compared)',
            );
        }

        return {
            success: true,
            data: {
                activeSessionsCount,
                workersStatus: tpEngineStatus,
                websocketConnected: wsStatus.connected,
                diagnostics: {
                    hasActiveSessions,
                    hasRecentHeartbeat,
                    heartbeatAgeSeconds,
                    potentialIssues,
                },
            },
            timestamp: now.toISOString(),
        };
    }

    /**
     * POST /api/v1/system/tp-engine/sync-orders
     * Manually sync orders with TP hits to frontend
     */
    @Post('tp-engine/sync-orders')
    @UseGuards(SupabaseAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({
        summary: 'Sync orders with TP hits',
        description:
            'Manually fetches orders with TP hits from database and emits order_update events to sync frontend. Useful when frontend is not immediately updated after TP hit.',
    })
    @ApiOkResponse({
        description: 'Orders synced successfully',
        schema: {
            type: 'object',
            properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                syncedCount: { type: 'number' },
                timestamp: { type: 'string' },
            },
        },
    })
    async syncOrdersWithTpHits(@CurrentUserId() userId: string) {
        try {
            if (!this.supabaseService.isDatabaseConnected()) {
                return {
                    success: false,
                    message: 'Database not connected',
                    syncedCount: 0,
                    timestamp: new Date().toISOString(),
                };
            }

            const client = this.supabaseService.getClient();
            if (!client) {
                return {
                    success: false,
                    message: 'Database client not available',
                    syncedCount: 0,
                    timestamp: new Date().toISOString(),
                };
            }

            // Fetch orders with TP hits for this user
            const { data: orders, error } = await client
                .from('trade_orders')
                .select('*')
                .eq('user_id', userId)
                .or('is_tp1_hit.eq.true,is_tp2_hit.eq.true');

            if (error) {
                this.logger.error(
                    'Failed to fetch orders with TP hits:',
                    error,
                );
                return {
                    success: false,
                    message: `Database error: ${error.message}`,
                    syncedCount: 0,
                    timestamp: new Date().toISOString(),
                };
            }

            if (!orders || orders.length === 0) {
                return {
                    success: true,
                    message: 'No orders with TP hits found',
                    syncedCount: 0,
                    timestamp: new Date().toISOString(),
                };
            }

            // Import MarketGateway to emit events
            const { MarketGateway } =
                await import('../websocket/market.gateway.js');
            // Note: This requires MarketGateway to be accessible - we'll need to inject it
            // For now, we'll use the marketFeedWorkerService's gateway reference

            // Format and emit order_update events for each order
            let syncedCount = 0;
            for (const dbOrder of orders) {
                try {
                    const formattedOrder =
                        this.marketFeedWorkerService.formatOrderFromDatabase(
                            dbOrder,
                        );

                    // Emit order_update event to sync frontend
                    this.marketGateway.server.emit('order_update', {
                        type: 'order_update',
                        orderId: dbOrder.order_id,
                        order: formattedOrder,
                        timestamp: new Date().toISOString(),
                    });

                    this.logger.debug(
                        `Synced order ${dbOrder.order_id} with TP hits to frontend`,
                    );
                    syncedCount++;
                } catch (orderError: any) {
                    this.logger.debug(
                        `Failed to sync order ${dbOrder.order_id}: ${orderError.message}`,
                    );
                }
            }

            return {
                success: true,
                message: `Found ${orders.length} orders with TP hits, ${syncedCount} processed`,
                syncedCount,
                timestamp: new Date().toISOString(),
            };
        } catch (error: any) {
            this.logger.error('Failed to sync orders with TP hits:', error);
            return {
                success: false,
                message: error.message || 'Failed to sync orders',
                syncedCount: 0,
                timestamp: new Date().toISOString(),
            };
        }
    }
}
