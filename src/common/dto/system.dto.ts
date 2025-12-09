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

export class SystemHealthResponseDto {
  @ApiProperty({ example: 'operational', enum: ['operational', 'degraded', 'down'] })
  status: 'operational' | 'degraded' | 'down';

  @ApiProperty({ example: 3600.5 })
  uptimeSeconds: number;

  @ApiProperty({ example: 25.5 })
  cpuPercent: number;

  @ApiProperty({ example: 150 })
  memoryMB: number;

  @ApiProperty({ example: 'production', enum: ['development', 'production'] })
  environment: string;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z' })
  lastUpdated: string;

  @ApiProperty({
    type: 'object',
    properties: {
      auth: { type: 'string', enum: ['ok', 'error'] },
      database: { type: 'string', enum: ['ok', 'error'] },
      market_ws: { type: 'string', enum: ['connected', 'stale', 'disconnected'] },
      trading_api: { type: 'string', enum: ['ok', 'warning', 'down'] },
      notifications: { type: 'string', enum: ['ok', 'error'] },
    },
  })
  services: {
    auth: 'ok' | 'error';
    database: 'ok' | 'error';
    market_ws: 'connected' | 'stale' | 'disconnected';
    trading_api: 'ok' | 'warning' | 'down';
    notifications: 'ok' | 'error';
  };
}

export class WebSocketStatusResponseDto {
  @ApiProperty({ example: true })
  connected: boolean;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', nullable: true })
  lastTickAt: string | null;

  @ApiProperty({ example: 5 })
  lastTickAgeSeconds: number;

  @ApiProperty({ example: 5 })
  subscribedSymbolsCount: number;

  @ApiProperty({ example: 2 })
  reconnectsLastHour: number;

  @ApiProperty({ example: 'operational', enum: ['operational', 'stale', 'reconnecting', 'down'] })
  status: 'operational' | 'stale' | 'reconnecting' | 'down';
}

export class DatabaseStatusResponseDto {
  @ApiProperty({ example: true })
  connected: boolean;

  @ApiProperty({ example: 50 })
  latencyMs: number;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', nullable: true })
  lastReadSuccessAt: string | null;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', nullable: true })
  lastWriteSuccessAt: string | null;

  @ApiProperty({ example: 'operational', enum: ['operational', 'degraded', 'down'] })
  status: 'operational' | 'degraded' | 'down';
}

export class TradingStatusResponseDto {
  @ApiProperty({ example: 'dhan' })
  broker: string;

  @ApiProperty({ example: true })
  restReachable: boolean;

  @ApiProperty({ example: 150 })
  lastRestLatencyMs: number;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', nullable: true })
  lastRestSuccessAt: string | null;

  @ApiProperty({ example: null, nullable: true })
  lastError: string | null;

  @ApiProperty({ example: true })
  tokenValid: boolean;

  @ApiProperty({ example: false })
  rateLimited: boolean;

  @ApiProperty({ example: 'operational', enum: ['operational', 'warning', 'down'] })
  status: 'operational' | 'warning' | 'down';
}

export class WorkerStatusDto {
  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', nullable: true })
  lastHeartbeatAt: string | null;

  @ApiProperty({ example: 1000, nullable: true })
  lastCycleMs: number | null;

  @ApiProperty({ example: 'operational', enum: ['operational', 'degraded', 'down', 'idle'] })
  status: 'operational' | 'degraded' | 'down' | 'idle';
}

export class WorkersStatusResponseDto {
  @ApiProperty({ type: WorkerStatusDto })
  ordersPolling: WorkerStatusDto;

  @ApiProperty({ type: WorkerStatusDto })
  marketFeedWorker: WorkerStatusDto;

  @ApiProperty({ type: WorkerStatusDto })
  tpEngine: WorkerStatusDto;

  @ApiProperty({ type: WorkerStatusDto })
  notifications: WorkerStatusDto;

  @ApiProperty({ example: 'operational', enum: ['operational', 'degraded', 'down'] })
  status: 'operational' | 'degraded' | 'down';
}

