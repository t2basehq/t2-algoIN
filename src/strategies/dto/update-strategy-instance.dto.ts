import { IsInt, Min, IsNotEmpty } from 'class-validator';

export class UpdateStrategyInstanceDto {
  @IsInt()
  @Min(1)
  @IsNotEmpty()
  lots_per_trade: number;
}
