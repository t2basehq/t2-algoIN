import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional } from 'class-validator';

export class IntradayHistoricalRequestDto {
    @ApiProperty({
        description: 'Time interval for candles (e.g., "1", "5", "15", "30", "60")',
        example: '5',
        default: '5',
    })
    @IsString()
    @IsOptional()
    interval?: string = '5';
}
