/**
 * Legacy API DTOs
 */

import { ApiProperty } from '@nestjs/swagger';

export class LegacyStatusResponseDto {
  @ApiProperty({ example: 'running', description: 'API status' })
  status: string;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Response timestamp' })
  timestamp: string;

  @ApiProperty({ example: 'Asia/Kolkata', description: 'Market timezone' })
  timezone: string;

  @ApiProperty({
    type: 'object',
    properties: {
      exchange: { type: 'string', example: 'NSE' },
      open: { type: 'string', example: '09:15' },
      close: { type: 'string', example: '15:30' },
    },
    description: 'Market information',
  })
  market: {
    exchange: string;
    open: string;
    close: string;
  };
}

export class LegacyMarketTimeResponseDto {
  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Current time in ISO format' })
  currentTime: string;

  @ApiProperty({ example: '15/1/2024, 4:00:00 pm', description: 'Current time in IST format' })
  istTime: string;

  @ApiProperty({ example: true, description: 'Whether market is currently open' })
  isMarketOpen: boolean;

  @ApiProperty({ example: false, description: 'Whether current time is within pre-market session (9:00-9:15 AM IST)' })
  isPreMarket: boolean;

  @ApiProperty({
    type: 'object',
    properties: {
      open: { type: 'string', example: '09:15' },
      close: { type: 'string', example: '15:30' },
    },
    description: 'Market hours',
  })
  marketHours: {
    open: string;
    close: string;
  };
}

export class LegacyHealthResponseDto {
  @ApiProperty({ example: 'healthy', description: 'System health status' })
  status: string;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Response timestamp' })
  timestamp: string;

  @ApiProperty({ example: 3600.5, description: 'System uptime in seconds' })
  uptime: number;
}

