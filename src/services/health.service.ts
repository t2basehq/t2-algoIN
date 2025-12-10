/**
 * Health Service
 * Aggregates health checks from all services and provides unified health status
 */

import { Injectable, Logger } from '@nestjs/common';
import { DhanHQWebSocketService } from './dhanhq-websocket.service.js';
import { SupabaseService } from './supabase.service.js';
import { MarketService } from './market.service.js';
// Type-only imports to avoid circular dependency at module load time
type OrdersPollingServiceType =
    import('./orders-polling.service.js').OrdersPollingService;
type MarketFeedWorkerServiceType =
    import('./market-feed-worker.service.js').MarketFeedWorkerService;
import { config } from '../config/config.js';
import {
    WS_THRESHOLDS,
    TRADING_THRESHOLDS,
    DATABASE_THRESHOLDS,
    WORKER_THRESHOLDS,
    AUTH_THRESHOLDS,
    NOTIFICATIONS_THRESHOLDS,
} from '../common/constants/health-thresholds.constants.js';

/**
 * Worker heartbeat storage
 */
interface WorkerHeartbeat {
    lastHeartbeatAt: Date | null;
    lastCycleMs: number | null;
    metadata?: Record<string, any>;
}

@Injectable()
export class HealthService {
    private readonly logger = new Logger(HealthService.name);

    // Worker heartbeats
    private workerHeartbeats = new Map<string, WorkerHeartbeat>();

    // Trading API health cache
    private tradingHealthCache: {
        data: any;
        timestamp: Date;
    } | null = null;
    private readonly TRADING_CACHE_TTL = 30000; // 30 seconds

    // Auth health tracking
    private lastAuthValidationAt: Date | null = null;
    private lastAuthValidationSuccess = false;

    // Notifications health tracking
    private lastNotificationSuccessAt: Date | null = null;

    private ordersPollingService: OrdersPollingServiceType | null = null;
    private marketFeedWorkerService: MarketFeedWorkerServiceType | null = null;

    constructor(
        private readonly dhanWebSocketService: DhanHQWebSocketService,
        private readonly supabaseService: SupabaseService,
        private readonly marketService: MarketService,
    ) {}

    /**
     * Set OrdersPollingService (called after initialization to avoid circular dependency)
     */
    setOrdersPollingService(service: OrdersPollingServiceType | null): void {
        this.ordersPollingService = service;
    }

    /**
     * Set MarketFeedWorkerService (called after initialization to avoid circular dependency)
     */
    setMarketFeedWorkerService(
        service: MarketFeedWorkerServiceType | null,
    ): void {
        this.marketFeedWorkerService = service;
    }

    /**
     * Update worker heartbeat
     */
    updateWorkerHeartbeat(
        workerName: string,
        lastCycleMs?: number,
        metadata?: Record<string, any>,
    ): void {
        this.workerHeartbeats.set(workerName, {
            lastHeartbeatAt: new Date(),
            lastCycleMs: lastCycleMs ?? null,
            metadata,
        });
    }

    /**
     * Update auth validation status
     */
    updateAuthValidation(success: boolean): void {
        this.lastAuthValidationAt = new Date();
        this.lastAuthValidationSuccess = success;
    }

    /**
     * Update notifications success
     */
    updateNotificationSuccess(): void {
        this.lastNotificationSuccessAt = new Date();
    }

    /**
     * Get overall system health
     */
    async getSystemHealth(): Promise<{
        status: 'operational' | 'degraded' | 'down';
        uptimeSeconds: number;
        cpuPercent: number;
        memoryMB: number;
        environment: string;
        lastUpdated: string;
        services: {
            auth: 'ok' | 'error';
            database: 'ok' | 'error';
            market_ws: 'connected' | 'stale' | 'disconnected';
            trading_api: 'ok' | 'warning' | 'down';
            notifications: 'ok' | 'error';
        };
    }> {
        // Get system stats
        const uptimeSeconds = process.uptime();
        const memoryUsage = process.memoryUsage();
        const memoryMB = Math.round(memoryUsage.heapUsed / 1024 / 1024);

        // Calculate CPU percent (simplified - actual CPU monitoring requires more complex logic)
        const cpuUsage = process.cpuUsage();
        const cpuPercent = 0; // Placeholder - would need time-based calculation

        const environment = process.env.NODE_ENV || 'development';

        // Get service statuses
        const authStatus = this.getAuthStatus();
        const databaseStatus = await this.getDatabaseStatus();
        const marketWsStatus = this.getMarketWsStatus();
        const tradingApiStatus = await this.getTradingApiStatus();
        const notificationsStatus = this.getNotificationsStatus();

        // Map to overall status
        const serviceStatuses = [
            authStatus === 'ok' ? 'operational' : 'down',
            databaseStatus === 'ok' ? 'operational' : 'down',
            marketWsStatus === 'connected'
                ? 'operational'
                : marketWsStatus === 'stale'
                  ? 'degraded'
                  : 'down',
            tradingApiStatus === 'ok'
                ? 'operational'
                : tradingApiStatus === 'warning'
                  ? 'degraded'
                  : 'down',
            notificationsStatus === 'ok' ? 'operational' : 'down',
        ];

        // Determine overall status (worst case)
        let overallStatus: 'operational' | 'degraded' | 'down' = 'operational';
        if (serviceStatuses.includes('down')) {
            overallStatus = 'down';
        } else if (serviceStatuses.includes('degraded')) {
            overallStatus = 'degraded';
        }

        return {
            status: overallStatus,
            uptimeSeconds,
            cpuPercent,
            memoryMB,
            environment,
            lastUpdated: new Date().toISOString(),
            services: {
                auth: authStatus,
                database: databaseStatus,
                market_ws: marketWsStatus,
                trading_api: tradingApiStatus,
                notifications: notificationsStatus,
            },
        };
    }

    /**
     * Get auth status
     */
    private getAuthStatus(): 'ok' | 'error' {
        if (!this.lastAuthValidationAt) {
            // Check if required env vars exist
            const hasRequiredEnvs = !!(
                config.supabase.url && config.supabase.anonKey
            );
            return hasRequiredEnvs ? 'ok' : 'error';
        }

        const ageSeconds = Math.floor(
            (Date.now() - this.lastAuthValidationAt.getTime()) / 1000,
        );

        if (
            this.lastAuthValidationSuccess &&
            ageSeconds <= AUTH_THRESHOLDS.LAST_VALIDATION_AGE_OK
        ) {
            return 'ok';
        }

        return 'error';
    }

    /**
     * Get database status
     */
    private async getDatabaseStatus(): Promise<'ok' | 'error'> {
        const isConnected = this.supabaseService.isDatabaseConnected();
        if (!isConnected) {
            return 'error';
        }

        // Try a simple probe
        try {
            const client = this.supabaseService.getClient();
            if (!client) {
                return 'error';
            }

            const startTime = Date.now();
            const { error } = (await Promise.race([
                client.from('profiles').select('count').limit(1),
                new Promise<{ error: any }>((resolve) =>
                    setTimeout(
                        () => resolve({ error: new Error('Timeout') }),
                        500,
                    ),
                ),
            ])) as any;

            if (error && error.message === 'Timeout') {
                return 'error';
            }

            return 'ok';
        } catch {
            return 'error';
        }
    }

    /**
     * Get market WebSocket status
     */
    private getMarketWsStatus(): 'connected' | 'stale' | 'disconnected' {
        const metrics = this.dhanWebSocketService.getHealthMetrics();

        if (!metrics.connected) {
            return 'disconnected';
        }

        if (metrics.isReconnecting) {
            return 'stale';
        }

        // Check if market is open
        const marketStatus = this.marketService.getMarketStatus();
        if (!marketStatus.isOpen) {
            // Market closed - any connection is fine
            return 'connected';
        }

        // Market open - check last tick age
        if (
            metrics.lastTickAgeSeconds <=
            WS_THRESHOLDS.LAST_TICK_AGE_OPERATIONAL
        ) {
            return 'connected';
        } else if (
            metrics.lastTickAgeSeconds <= WS_THRESHOLDS.LAST_TICK_AGE_STALE
        ) {
            return 'stale';
        } else {
            return 'disconnected';
        }
    }

    /**
     * Get trading API status
     */
    private async getTradingApiStatus(): Promise<'ok' | 'warning' | 'down'> {
        // Check cache first
        if (this.tradingHealthCache) {
            const age =
                Date.now() - this.tradingHealthCache.timestamp.getTime();
            if (age < this.TRADING_CACHE_TTL) {
                return this.tradingHealthCache.data.status;
            }
        }

        // Run probe
        try {
            const startTime = Date.now();
            const response = await Promise.race([
                fetch(`${config.dhan.baseUrl}/v2/profile`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        // Note: This probe might fail without auth, but we're checking reachability
                    },
                }),
                new Promise<Response>((resolve) =>
                    setTimeout(
                        () => resolve({ ok: false, status: 408 } as Response),
                        800,
                    ),
                ),
            ]);

            const latencyMs = Date.now() - startTime;

            if (!response.ok) {
                if (response.status === 400) {
                    // 400 is expected when we don't pass access token - API is reachable and working correctly
                    // This proves the API is up and validating requests properly
                    const status =
                        latencyMs <= TRADING_THRESHOLDS.LATENCY_OPERATIONAL
                            ? 'ok'
                            : 'warning';
                    this.tradingHealthCache = {
                        data: { status },
                        timestamp: new Date(),
                    };
                    return status;
                }

                if (response.status === 401 || response.status === 403) {
                    // Token invalid - but API is reachable
                    this.tradingHealthCache = {
                        data: { status: 'warning' as const },
                        timestamp: new Date(),
                    };
                    return 'warning';
                }

                if (response.status === 429) {
                    // Rate limited
                    this.tradingHealthCache = {
                        data: { status: 'warning' as const },
                        timestamp: new Date(),
                    };
                    return 'warning';
                }

                if (response.status >= 500) {
                    // Server error
                    this.tradingHealthCache = {
                        data: { status: 'warning' as const },
                        timestamp: new Date(),
                    };
                    return 'warning';
                }

                // Other errors - API might be down
                this.tradingHealthCache = {
                    data: { status: 'down' as const },
                    timestamp: new Date(),
                };
                return 'down';
            }

            // Success
            const status =
                latencyMs <= TRADING_THRESHOLDS.LATENCY_OPERATIONAL
                    ? 'ok'
                    : 'warning';

            this.tradingHealthCache = {
                data: { status },
                timestamp: new Date(),
            };

            return status;
        } catch (error) {
            // Network error or timeout
            this.tradingHealthCache = {
                data: { status: 'down' as const },
                timestamp: new Date(),
            };
            return 'down';
        }
    }

    /**
     * Get notifications status
     */
    private getNotificationsStatus(): 'ok' | 'error' {
        if (!this.lastNotificationSuccessAt) {
            return 'ok'; // Assume ok if never tried
        }

        const ageSeconds = Math.floor(
            (Date.now() - this.lastNotificationSuccessAt.getTime()) / 1000,
        );

        if (ageSeconds <= NOTIFICATIONS_THRESHOLDS.LAST_SUCCESS_AGE_OK) {
            return 'ok';
        }

        return 'error';
    }

    /**
     * Get workers status
     */
    getWorkersStatus(): {
        ordersPolling: {
            lastHeartbeatAt: string | null;
            lastCycleMs: number | null;
            status: 'operational' | 'degraded' | 'down' | 'idle';
        };
        marketFeedWorker: {
            lastHeartbeatAt: string | null;
            lastCycleMs: number | null;
            status: 'operational' | 'degraded' | 'down';
        };
        tpEngine: {
            lastHeartbeatAt: string | null;
            lastCycleMs: number | null;
            status: 'operational' | 'degraded' | 'down' | 'idle';
        };
        notifications: {
            lastHeartbeatAt: string | null;
            lastCycleMs: number | null;
            status: 'operational' | 'degraded' | 'down';
        };
        status: 'operational' | 'degraded' | 'down';
    } {
        const now = new Date();

        // Orders polling worker - check if there are active users first
        // Only show status as operational/degraded/down if there are active users
        // Otherwise show as 'idle' (not polling any users)
        const ordersPollingHeartbeat =
            this.workerHeartbeats.get('ordersPolling');

        // Check if there are active users to poll for FIRST
        // This is the primary check - if no active users, always return 'idle'
        let hasActiveUsers = false;
        if (
            this.ordersPollingService &&
            typeof this.ordersPollingService.getActiveUsersCount === 'function'
        ) {
            try {
                const activeUsersCount =
                    this.ordersPollingService.getActiveUsersCount();
                hasActiveUsers = activeUsersCount > 0;
                this.logger.debug(
                    `Orders polling: activeUsersCount=${activeUsersCount}, hasActiveUsers=${hasActiveUsers}`,
                );
            } catch (error) {
                // If we can't check, assume no active users (idle state)
                this.logger.debug(
                    'Could not check active users count for orders polling:',
                    error,
                );
                hasActiveUsers = false;
            }
        } else {
            // Service not available or method doesn't exist - assume idle (not an error)
            this.logger.debug(
                'Orders polling service not available or method missing, assuming idle state',
            );
            hasActiveUsers = false;
        }

        // Determine status based on active users
        let ordersPollingStatus: 'operational' | 'degraded' | 'down' | 'idle';

        if (!hasActiveUsers) {
            // No active users - worker is idle (not polling anything)
            // This is fine, not an error - ALWAYS return 'idle' in this case
            // Do NOT check heartbeat when there are no active users
            ordersPollingStatus = 'idle';
            this.logger.debug(
                `Orders polling: no active users, status=idle (heartbeat check skipped)`,
            );
        } else {
            // There are active users - check heartbeat status to determine if worker is operational
            const heartbeatStatus = this.getWorkerStatus(
                ordersPollingHeartbeat,
                now,
            );
            ordersPollingStatus = heartbeatStatus;
            this.logger.debug(
                `Orders polling: hasActiveUsers=true, heartbeatStatus=${heartbeatStatus}, finalStatus=${ordersPollingStatus}`,
            );
        }

        // Market feed worker (use last tick from WS service)
        const wsMetrics = this.dhanWebSocketService.getHealthMetrics();
        const marketFeedWorkerStatus = this.getWorkerStatus(
            {
                lastHeartbeatAt: wsMetrics.lastTickAt,
                lastCycleMs: null,
            },
            now,
        );

        // TP engine - check if there are active sessions first
        // Only show status as operational/degraded/down if there are active sessions
        // Otherwise show as 'idle' (not monitoring any orders)
        const tpEngineHeartbeat = this.workerHeartbeats.get('tpEngine');
        let tpEngineStatus: 'operational' | 'degraded' | 'down' | 'idle' =
            'idle';

        // Check if there are active sessions (orders with swing values being monitored)
        const activeSessionsCount =
            this.marketFeedWorkerService?.getActiveSessionsCount() ?? 0;
        const hasActiveSessions = activeSessionsCount > 0;

        if (hasActiveSessions) {
            // Only check heartbeat status if there are active sessions
            tpEngineStatus = this.getWorkerStatus(tpEngineHeartbeat, now);
        } else {
            // No active sessions - engine is idle (not monitoring anything)
            tpEngineStatus = 'idle';
        }

        // Notifications - custom logic:
        // - If null (no notifications created yet) → "operational" (system ready, just not used)
        // - If recent (≤ 15 minutes) → "operational"
        // - If old (> 15 minutes) → "down" (potential issue)
        let notificationsStatus: 'operational' | 'degraded' | 'down' =
            'operational';
        if (!this.lastNotificationSuccessAt) {
            // No notifications created yet - system is ready, just not used
            // This is fine, not an error
            notificationsStatus = 'operational';
        } else {
            // Check age of last successful notification
            const ageSeconds = Math.floor(
                (now.getTime() - this.lastNotificationSuccessAt.getTime()) /
                    1000,
            );

            if (ageSeconds <= NOTIFICATIONS_THRESHOLDS.LAST_SUCCESS_AGE_OK) {
                // Recent success (≤ 15 minutes) - operational
                notificationsStatus = 'operational';
            } else {
                // Last success was > 15 minutes ago - potential issue
                notificationsStatus = 'down';
            }
        }

        // Overall status (worst case, excluding 'idle' from consideration)
        const statuses = [
            ordersPollingStatus === 'idle'
                ? 'operational'
                : ordersPollingStatus, // Treat 'idle' as operational for overall status
            marketFeedWorkerStatus,
            tpEngineStatus === 'idle' ? 'operational' : tpEngineStatus, // Treat 'idle' as operational for overall status
            notificationsStatus,
        ];
        let overallStatus: 'operational' | 'degraded' | 'down' = 'operational';
        if (statuses.includes('down')) {
            overallStatus = 'down';
        } else if (statuses.includes('degraded')) {
            overallStatus = 'degraded';
        }

        return {
            ordersPolling: {
                lastHeartbeatAt:
                    ordersPollingHeartbeat?.lastHeartbeatAt?.toISOString() ??
                    null,
                lastCycleMs: ordersPollingHeartbeat?.lastCycleMs ?? null,
                status: ordersPollingStatus,
            },
            marketFeedWorker: {
                lastHeartbeatAt: wsMetrics.lastTickAt?.toISOString() ?? null,
                lastCycleMs: null,
                status: marketFeedWorkerStatus,
            },
            tpEngine: {
                lastHeartbeatAt:
                    tpEngineHeartbeat?.lastHeartbeatAt?.toISOString() ?? null,
                lastCycleMs: null,
                status: tpEngineStatus,
            },
            notifications: {
                lastHeartbeatAt:
                    this.lastNotificationSuccessAt?.toISOString() ?? null,
                lastCycleMs: null,
                status: notificationsStatus,
            },
            status: overallStatus,
        };
    }

    /**
     * Get worker status based on heartbeat
     */
    private getWorkerStatus(
        heartbeat: WorkerHeartbeat | undefined,
        now: Date,
    ): 'operational' | 'degraded' | 'down' {
        if (!heartbeat || !heartbeat.lastHeartbeatAt) {
            return 'down';
        }

        const ageSeconds = Math.floor(
            (now.getTime() - heartbeat.lastHeartbeatAt.getTime()) / 1000,
        );

        if (ageSeconds <= WORKER_THRESHOLDS.HEARTBEAT_OPERATIONAL) {
            return 'operational';
        } else if (ageSeconds <= WORKER_THRESHOLDS.HEARTBEAT_DEGRADED) {
            return 'degraded';
        } else {
            return 'down';
        }
    }
}
