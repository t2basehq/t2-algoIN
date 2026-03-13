import { IsString, IsNotEmpty, IsInt, Min, IsOptional, IsIn, ValidateNested, IsMilitaryTime } from 'class-validator';
import { Type } from 'class-transformer';

export class SessionTimesDto {
  @IsMilitaryTime()
  morning_start_time: string;

  @IsMilitaryTime()
  morning_end_time: string;

  @IsMilitaryTime()
  afternoon_start_time: string;

  @IsMilitaryTime()
  afternoon_end_time: string;

  @IsMilitaryTime()
  session_close_time: string;
}

export class ActivateStrategyDto {
  @IsString()
  @IsNotEmpty()
  symbol_id: string;

  @IsInt()
  @Min(1)
  lots_per_trade: number;

  @IsOptional()
  @IsIn(['MOCK', 'LIVE'])
  mode?: 'MOCK' | 'LIVE';

  @IsOptional()
  @ValidateNested()
  @Type(() => SessionTimesDto)
  session_times?: SessionTimesDto;
}
