/**
 * System DTOs
 */

import { ApiProperty } from '@nestjs/swagger';

export class MemoryUsageDto {
  @ApiProperty({ example: 50000000, description: 'RSS memory usage in bytes' })
  rss: number;

  @ApiProperty({ example: 30000000, description: 'Heap total in bytes' })
  heapTotal: number;

  @ApiProperty({ example: 20000000, description: 'Heap used in bytes' })
  heapUsed: number;

  @ApiProperty({ example: 10000000, description: 'External memory in bytes' })
  external: number;

  @ApiProperty({ example: 5000000, description: 'Array buffers in bytes' })
  arrayBuffers: number;
}

export class HealthResponseDto {
  @ApiProperty({ example: true, description: 'Request success status' })
  success: boolean;

  @ApiProperty({ example: 'healthy', description: 'System health status' })
  status: string;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Response timestamp' })
  timestamp: string;

  @ApiProperty({ example: 3600.5, description: 'System uptime in seconds' })
  uptime: number;

  @ApiProperty({ type: MemoryUsageDto, description: 'Memory usage information' })
  memory: MemoryUsageDto;
}

export class CacheStatsDto {
  @ApiProperty({ example: 150, description: 'Number of cache hits' })
  hits: number;

  @ApiProperty({ example: 50, description: 'Number of cache misses' })
  misses: number;

  @ApiProperty({ example: '75.00', description: 'Cache hit rate percentage' })
  hitRate: string;

  @ApiProperty({ example: 10, description: 'Number of cached keys' })
  keys: number;
}

export class ProcessStatsDto {
  @ApiProperty({ example: 3600.5, description: 'Process uptime in seconds' })
  uptime: number;

  @ApiProperty({ type: MemoryUsageDto, description: 'Memory usage information' })
  memory: MemoryUsageDto;

  @ApiProperty({ example: { user: 1000000, system: 500000 }, description: 'CPU usage information' })
  cpu: {
    user: number;
    system: number;
  };
}

export class WebSocketStatsDto {
  @ApiProperty({ example: true, description: 'WebSocket connection status' })
  connected: boolean;

  @ApiProperty({ example: 2, description: 'Number of subscribed instruments' })
  subscribedCount: number;
}

export class SystemStatsDataDto {
  @ApiProperty({ type: CacheStatsDto, description: 'Cache statistics' })
  cache: CacheStatsDto;

  @ApiProperty({ type: WebSocketStatsDto, description: 'WebSocket connection statistics', required: false })
  websocket?: WebSocketStatsDto;

  @ApiProperty({ type: ProcessStatsDto, description: 'Process statistics' })
  process: ProcessStatsDto;
}

export class SystemStatsResponseDto {
  @ApiProperty({ example: true, description: 'Request success status' })
  success: boolean;

  @ApiProperty({ type: SystemStatsDataDto, description: 'System statistics data' })
  data: SystemStatsDataDto;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Response timestamp' })
  timestamp: string;
}

