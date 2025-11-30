/**
 * Common DTOs
 */

import { ApiProperty } from '@nestjs/swagger';

export class SimpleHealthResponseDto {
  @ApiProperty({ example: 'healthy', description: 'System health status' })
  status: string;
}

export class ErrorResponseDto {
  @ApiProperty({
    type: 'object',
    properties: {
      message: { type: 'string', example: 'Error message' },
    },
    description: 'Error details',
  })
  error: {
    message: string;
    stack?: string;
  };

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z', description: 'Error timestamp' })
  timestamp: string;

  @ApiProperty({ example: '/api/v1/market/status', description: 'Request path' })
  path: string;
}

