/**
 * Market Status DTOs
 */

import { ApiProperty } from '@nestjs/swagger';

export class MarketStatusDto {
  @ApiProperty({ example: 'NSE', description: 'Stock exchange name' })
  exchange: string;

  @ApiProperty({ example: 'Asia/Kolkata', description: 'Market timezone' })
  timezone: string;

  @ApiProperty({ example: '09:15', description: 'Market open time (IST)' })
  marketOpen: string;

  @ApiProperty({ example: '15:30', description: 'Market close time (IST)' })
  marketClose: string;

  @ApiProperty({ example: true, description: 'Whether market is currently open' })
  isOpen: boolean;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Current time in ISO format' })
  currentTime: string;

  @ApiProperty({ example: '15/1/2024, 4:00:00 pm', description: 'Current time in IST format' })
  istTime: string;
}

export class MarketStatusResponseDto {
  @ApiProperty({ example: true, description: 'Request success status' })
  success: boolean;

  @ApiProperty({ type: MarketStatusDto, description: 'Market status data' })
  data: MarketStatusDto;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Response timestamp' })
  timestamp: string;
}

export class TimeUntilChangeDto {
  @ApiProperty({ example: 'close', enum: ['open', 'close'], description: 'Next market action' })
  action: string;

  @ApiProperty({ example: 120, description: 'Minutes until market open/close' })
  minutes: number;
}

export class MarketTimeDataDto {
  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Current time in ISO format' })
  currentTime: string;

  @ApiProperty({ example: '15/1/2024, 4:00:00 pm', description: 'Current time in IST format' })
  istTime: string;

  @ApiProperty({ example: true, description: 'Whether market is currently open' })
  isMarketOpen: boolean;

  @ApiProperty({ example: false, description: 'Whether current time is within pre-market session (9:00-9:15 AM IST)' })
  isPreMarket: boolean;

  @ApiProperty({ type: TimeUntilChangeDto, description: 'Time until next market change' })
  timeUntilChange: TimeUntilChangeDto;
}

export class MarketTimeResponseDto {
  @ApiProperty({ example: true, description: 'Request success status' })
  success: boolean;

  @ApiProperty({ type: MarketTimeDataDto, description: 'Market time data' })
  data: MarketTimeDataDto;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Response timestamp' })
  timestamp: string;
}

