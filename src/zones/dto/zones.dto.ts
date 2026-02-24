import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { 
    IsString, 
    IsNumber, 
    IsBoolean, 
    IsEnum, 
    IsArray, 
    ValidateNested, 
    IsNotEmpty 
} from 'class-validator';

export enum ZoneStatus {
    ACTIVE = 'ACTIVE',
    BREAKOUT = 'BREAKOUT',
    BOF_TRIGGERED = 'BOF_TRIGGERED',
    BOF_SIGNAL = 'BOF_SIGNAL',
    TRADED = 'TRADED',
    EXPIRED = 'EXPIRED'
}

export class CreateZoneDto {
    @ApiProperty({ description: 'Symbol ID or identifier (e.g., SUNPHARMA)' })
    @IsString()
    @IsNotEmpty()
    symbol_id: string;

    @ApiProperty({ description: 'Timeframe for the zone (e.g., 30m)' })
    @IsString()
    @IsNotEmpty()
    zone_timeframe: string;

    @ApiProperty({ description: 'Price level for the zone' })
    @IsNumber()
    v_zone_price: number;

    @ApiProperty({ description: 'Is this a V-High/Resistance zone?', default: false })
    @IsBoolean()
    is_v_high: boolean;

    @ApiProperty({ description: 'Is this a V-Low/Support zone?', default: false })
    @IsBoolean()
    is_v_low: boolean;

    @ApiProperty({ enum: ZoneStatus, description: 'Current status of the zone', required: false, default: ZoneStatus.ACTIVE })
    @IsEnum(ZoneStatus)
    status?: ZoneStatus = ZoneStatus.ACTIVE;
    
    @ApiProperty({ description: 'Number of times price touched the zone', required: false, default: 0 })
    @IsNumber()
    touch_count?: number = 0;
}

export class CreateBulkZonesDto {
    @ApiProperty({ type: [CreateZoneDto], description: 'Array of zones to insert' })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => CreateZoneDto)
    zones: CreateZoneDto[];
}
