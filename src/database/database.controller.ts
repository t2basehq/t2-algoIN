/**
 * Database API Controller v1 - Supabase data endpoints
 */

import { Controller, Get, Query, Param, Header } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiOkResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { SupabaseService } from '../services/supabase.service.js';
import { CacheTTL } from '../common/decorators/cache.decorator.js';
import { DatabaseStatusResponseDto } from '../common/dto/system.dto.js';
import { DATABASE_THRESHOLDS } from '../common/constants/health-thresholds.constants.js';

@ApiTags('Database')
@Controller('api/v1/database')
export class DatabaseController {
  constructor(private readonly supabaseService: SupabaseService) {}

  /**
   * GET /api/v1/database/status
   * Get database connection status with latency probes
   */
  @Get('status')
  @CacheTTL(10) // Cache for 10 seconds
  @ApiOperation({
    summary: 'Get database connection status',
    description: 'Returns the connection status of the Supabase database with read/write latency probes.',
  })
  @ApiOkResponse({
    description: 'Database status retrieved successfully',
    type: DatabaseStatusResponseDto,
  })
  @Header('X-Cache', 'miss')
  async getStatus(): Promise<DatabaseStatusResponseDto> {
    const isConnected = this.supabaseService.isDatabaseConnected();
    
    if (!isConnected) {
      return {
        connected: false,
        latencyMs: 0,
        lastReadSuccessAt: null,
        lastWriteSuccessAt: null,
        status: 'down',
      };
    }

    // Run read and write probes
    let readSuccess = false;
    let writeSuccess = false;
    let readLatency = 0;
    let writeLatency = 0;
    const now = new Date();

    try {
      // Read probe
      const readStart = Date.now();
      const client = this.supabaseService.getClient();
      if (client) {
        const { error: readError } = await Promise.race([
          client.from('profiles').select('count').limit(1),
          new Promise<{ error: any }>((resolve) =>
            setTimeout(() => resolve({ error: new Error('Timeout') }), 500),
          ),
        ]) as any;

        readLatency = Date.now() - readStart;
        readSuccess = !readError || readError.message !== 'Timeout';
      }
    } catch {
      readSuccess = false;
    }

    try {
      // Write probe (upsert a tiny health row)
      const writeStart = Date.now();
      const client = this.supabaseService.getClient();
      if (client) {
        // Try to upsert a system_events row as a write test
        const { error: writeError } = await Promise.race([
          client
            .from('system_events')
            .upsert(
              {
                event_type: 'health_check',
                message: 'Health check write probe',
                metadata: { timestamp: now.toISOString() },
              },
              { onConflict: 'id', ignoreDuplicates: true },
            )
            .select()
            .limit(1),
          new Promise<{ error: any }>((resolve) =>
            setTimeout(() => resolve({ error: new Error('Timeout') }), 500),
          ),
        ]) as any;

        writeLatency = Date.now() - writeStart;
        writeSuccess = !writeError || writeError.message !== 'Timeout';
      }
    } catch {
      writeSuccess = false;
    }

    const totalLatency = readLatency + writeLatency;
    const bothSuccess = readSuccess && writeSuccess;

    // Determine status
    let status: 'operational' | 'degraded' | 'down' = 'down';
    if (bothSuccess) {
      if (totalLatency <= DATABASE_THRESHOLDS.LATENCY_OPERATIONAL) {
        status = 'operational';
      } else {
        status = 'degraded';
      }
    }

    return {
      connected: bothSuccess,
      latencyMs: totalLatency,
      lastReadSuccessAt: readSuccess ? now.toISOString() : null,
      lastWriteSuccessAt: writeSuccess ? now.toISOString() : null,
      status,
    };
  }

  /**
   * GET /api/v1/database/market-history
   * Get market status history
   */
  @Get('market-history')
  @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
  @CacheTTL(60) // Cache for 60 seconds
  @ApiOperation({
    summary: 'Get market status history',
    description: 'Returns historical market status data from the database.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of records to return (default: 100, max: 1000)',
  })
  @ApiOkResponse({
    description: 'Market history retrieved successfully',
  })
  @ApiResponse({
    status: 503,
    description: 'Database not connected',
  })
  async getMarketHistory(@Query('limit') limit?: string) {
    if (!this.supabaseService.isDatabaseConnected()) {
      return {
        success: false,
        error: 'Database not connected',
        data: [],
        timestamp: new Date().toISOString(),
      };
    }

    const limitNum = Math.min(parseInt(limit || '100', 10), 1000);
    const history = await this.supabaseService.getMarketStatusHistory(limitNum);

    return {
      success: true,
      data: history,
      count: history.length,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * GET /api/v1/database/trading-logs
   * Get trading logs
   */
  @Get('trading-logs')
  @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
  @CacheTTL(30) // Cache for 30 seconds
  @ApiOperation({
    summary: 'Get trading logs',
    description: 'Returns trading activity logs from the database.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of records to return (default: 100, max: 1000)',
  })
  @ApiOkResponse({
    description: 'Trading logs retrieved successfully',
  })
  @ApiResponse({
    status: 503,
    description: 'Database not connected',
  })
  async getTradingLogs(@Query('limit') limit?: string) {
    if (!this.supabaseService.isDatabaseConnected()) {
      return {
        success: false,
        error: 'Database not connected',
        data: [],
        timestamp: new Date().toISOString(),
      };
    }

    const limitNum = Math.min(parseInt(limit || '100', 10), 1000);
    const logs = await this.supabaseService.getTradingLogs(limitNum);

    return {
      success: true,
      data: logs,
      count: logs.length,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * GET /api/v1/database/system-events
   * Get system events
   */
  @Get('system-events')
  @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
  @CacheTTL(30) // Cache for 30 seconds
  @ApiOperation({
    summary: 'Get system events',
    description: 'Returns system events and logs from the database.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of records to return (default: 100, max: 1000)',
  })
  @ApiQuery({
    name: 'eventType',
    required: false,
    type: String,
    description: 'Filter by event type (e.g., market_open, market_close, error)',
  })
  @ApiOkResponse({
    description: 'System events retrieved successfully',
  })
  @ApiResponse({
    status: 503,
    description: 'Database not connected',
  })
  async getSystemEvents(
    @Query('limit') limit?: string,
    @Query('eventType') eventType?: string,
  ) {
    if (!this.supabaseService.isDatabaseConnected()) {
      return {
        success: false,
        error: 'Database not connected',
        data: [],
        timestamp: new Date().toISOString(),
      };
    }

    const limitNum = Math.min(parseInt(limit || '100', 10), 1000);
    const events = await this.supabaseService.getSystemEvents(
      limitNum,
      eventType,
    );

    return {
      success: true,
      data: events,
      count: events.length,
      timestamp: new Date().toISOString(),
    };
  }
}

