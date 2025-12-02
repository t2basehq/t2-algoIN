/**
 * System API Controller v1
 */

import { Controller, Get, Post } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { CacheService } from '../services/cache.service.js';
import { DhanHQWebSocketService } from '../services/dhanhq-websocket.service.js';
import {
  HealthResponseDto,
  SystemStatsResponseDto,
} from '../common/dto/system.dto.js';

@ApiTags('System')
@Controller('api/v1/system')
export class SystemController {
  constructor(
    private readonly cacheService: CacheService,
    private readonly dhanWebSocketService: DhanHQWebSocketService,
  ) {}

  /**
   * GET /api/v1/system/health
   * Health check endpoint
   */
  @Get('health')
  @ApiOperation({
    summary: 'Health check',
    description: 'Returns the health status of the system including uptime and memory usage. This endpoint is not rate limited.',
  })
  @ApiOkResponse({
    description: 'System is healthy',
    type: HealthResponseDto,
  })
  getHealth(): HealthResponseDto {
    return {
      success: true,
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
    };
  }

  /**
   * GET /api/v1/system/stats
   * Get system statistics
   */
  @Get('stats')
  @ApiOperation({
    summary: 'Get system statistics',
    description: 'Returns detailed system statistics including cache performance metrics and process information (uptime, memory, CPU usage).',
  })
  @ApiOkResponse({
    description: 'System statistics retrieved successfully',
    type: SystemStatsResponseDto,
  })
  getStats(): SystemStatsResponseDto {
    const cacheStats = this.cacheService.getStats();

    return {
      success: true,
      data: {
        cache: cacheStats,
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
   * POST /api/v1/system/kill
   * Kill all WebSocket and API connections
   */
  @Post('kill')
  @ApiOperation({
    summary: 'Kill all connections',
    description: 'Disconnects all WebSocket connections and stops all API polling. This is a killswitch to completely stop all data feeds.',
  })
  @ApiOkResponse({
    description: 'All connections killed successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        timestamp: { type: 'string' },
      },
    },
  })
  async killConnections() {
    try {
      // Disconnect DhanHQ WebSocket
      await this.dhanWebSocketService.disconnect();
      
      return {
        success: true,
        message: 'All connections killed successfully',
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        success: false,
        message: error.message || 'Failed to kill connections',
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * POST /api/v1/system/restart
   * Restart all WebSocket and API connections
   */
  @Post('restart')
  @ApiOperation({
    summary: 'Restart all connections',
    description: 'Reconnects all WebSocket connections and restarts API polling. This restores all data feeds after a kill.',
  })
  @ApiOkResponse({
    description: 'All connections restarted successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        timestamp: { type: 'string' },
      },
    },
  })
  async restartConnections() {
    try {
      // Reconnect DhanHQ WebSocket
      await this.dhanWebSocketService.connect();
      
      return {
        success: true,
        message: 'All connections restarted successfully',
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        success: false,
        message: error.message || 'Failed to restart connections',
        timestamp: new Date().toISOString(),
      };
    }
  }
}

