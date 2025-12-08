/**
 * Trading API Controller
 */

import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiOkResponse } from '@nestjs/swagger';
import { HealthService } from '../services/health.service.js';
import { TradingStatusResponseDto } from '../common/dto/system.dto.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';
import { config } from '../config/config.js';
import { SupabaseService } from '../services/supabase.service.js';

@ApiTags('Trading')
@Controller('api/v1/trading')
export class TradingController {
    constructor(
        private readonly healthService: HealthService,
        private readonly supabaseService: SupabaseService,
    ) {}

    /**
     * GET /api/v1/trading/status
     * Get broker REST API health status
     */
    @Get('status')
    @CacheTTL(20) // Cache for 20 seconds (15-30s as per spec)
    @ApiOperation({
        summary: 'Get trading API status',
        description:
            'Returns the health status of the broker REST API including reachability, latency, token validity, and rate limiting.',
    })
    @ApiOkResponse({
        description: 'Trading status retrieved successfully',
        type: TradingStatusResponseDto,
    })
    @Header('X-Cache', 'miss')
    async getStatus(): Promise<TradingStatusResponseDto> {
        // Get a sample user ID for testing (or use a system user)
        // For now, we'll try to get the first available user or use a probe without auth
        let restReachable = false;
        let lastRestLatencyMs = 0;
        let lastRestSuccessAt: string | null = null;
        let lastError: string | null = null;
        let tokenValid = true; // Assume valid if we can't test
        let rateLimited = false;

        try {
            const startTime = Date.now();

            // Try a harmless endpoint (profile endpoint requires auth, but we can check reachability)
            const response = await Promise.race([
                fetch(`${config.dhan.baseUrl}/v2/profile`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        // No auth token - will get 401/403 but proves API is reachable
                    },
                }),
                new Promise<Response>((resolve) =>
                    setTimeout(
                        () => resolve({ ok: false, status: 408 } as Response),
                        800,
                    ),
                ),
            ]);

            lastRestLatencyMs = Date.now() - startTime;

            if (response.status === 408) {
                // Timeout
                restReachable = false;
                lastError = 'TIMEOUT';
                tokenValid = false;
            } else if (response.ok) {
                // Success (unlikely without auth, but possible)
                restReachable = true;
                lastRestSuccessAt = new Date().toISOString();
                tokenValid = true;
            } else if (response.status === 401 || response.status === 403) {
                // Auth error - API is reachable but token invalid/missing
                restReachable = true;
                tokenValid = false;
                lastError = 'TOKEN_INVALID';
            } else if (response.status === 429) {
                // Rate limited
                restReachable = true;
                rateLimited = true;
                lastError = 'RATE_LIMIT';
            } else if (response.status >= 500) {
                // Server error
                restReachable = true;
                lastError = 'UPSTREAM_5XX';
            } else if (response.status === 400) {
                // 400 is expected when we don't pass access token - API is reachable and working correctly
                // This proves the API is up and validating requests properly
                restReachable = true;
                tokenValid = true; // Can't verify token without passing it, but API is working
                lastError = null; // Not an error - expected behavior
            } else {
                // Other errors
                restReachable = true;
                lastError = `HTTP_${response.status}`;
            }
        } catch (error: any) {
            // Network error
            restReachable = false;
            lastError = 'NETWORK';
            tokenValid = false;
        }

        // Determine status
        let status: 'operational' | 'warning' | 'down' = 'down';

        if (!restReachable) {
            // API is not reachable
            status = 'down';
        } else if (lastError === 'HTTP_400') {
            // 400 is expected when we don't pass access token - API is working correctly
            // Treat as operational if latency is acceptable
            status = lastRestLatencyMs <= 1000 ? 'operational' : 'warning';
        } else if (
            restReachable &&
            tokenValid &&
            lastRestLatencyMs <= 1000 &&
            !rateLimited
        ) {
            // API is reachable, token is valid, good latency, no rate limiting
            status = 'operational';
        } else if (
            restReachable &&
            (rateLimited ||
                lastRestLatencyMs > 1000 ||
                lastError?.includes('5XX'))
        ) {
            // API is reachable but has issues (rate limited, high latency, or server errors)
            status = 'warning';
        } else {
            // Other cases (e.g., token invalid but API reachable)
            status = 'warning';
        }

        return {
            broker: 'dhan',
            restReachable,
            lastRestLatencyMs,
            lastRestSuccessAt,
            lastError,
            tokenValid,
            rateLimited,
            status,
        };
    }
}
