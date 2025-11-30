/**
 * System API Controller v1
 */

import { Controller, Get } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { CacheService } from '../services/cache.service.js';
import {
  HealthResponseDto,
  SystemStatsResponseDto,
} from '../common/dto/system.dto.js';

@ApiTags('System')
@Controller('api/v1/system')
export class SystemController {
  constructor(private readonly cacheService: CacheService) {}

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
}

