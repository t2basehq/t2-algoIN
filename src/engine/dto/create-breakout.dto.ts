import { IsString, IsNumber, IsEnum, IsUUID, IsNotEmpty } from 'class-validator';

export enum BreakoutSide {
  HIGH = 'HIGH',
  LOW = 'LOW',
}

export class CreateBreakoutDto {
  @IsUUID()
  @IsNotEmpty()
  strategy_instance_id: string;

  @IsUUID()
  @IsNotEmpty()
  zone_group_id: string;

  @IsEnum(BreakoutSide)
  @IsNotEmpty()
  breakout_side: BreakoutSide;

  @IsNumber()
  @IsNotEmpty()
  spot_price: number;

  @IsString()
  @IsNotEmpty()
  timestamp: string;
}
