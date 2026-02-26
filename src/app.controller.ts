/**
 * App Controller - Handles root routes and SPA fallback
 */

import { Controller, Get } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
} from '@nestjs/swagger';
import { SimpleHealthResponseDto } from './common/dto/common.dto.js';

@ApiTags('Health')
@Controller()
export class AppController {
  @Get('ping')
  ping() {
    return { status: 'ok', time: new Date().toISOString() };
  }

  /**
   * GET /health
   * Health check endpoint (no rate limit)
   */
  @Get('health')
  @ApiOperation({
    summary: 'Simple health check',
    description: 'Returns a simple health status. This endpoint is not rate limited and can be used for load balancer health checks.',
  })
  @ApiOkResponse({
    description: 'System is healthy',
    type: SimpleHealthResponseDto,
  })
  getHealth(): SimpleHealthResponseDto {
    return { status: 'healthy' };
  }
}

