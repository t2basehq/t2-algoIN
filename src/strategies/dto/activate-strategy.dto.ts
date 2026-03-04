import { IsString, IsNotEmpty, IsInt, Min } from 'class-validator';

export class ActivateStrategyDto {
  @IsString()
  @IsNotEmpty()
  symbol_id: string;

  @IsInt()
  @Min(1)
  lots_per_trade: number;
}
