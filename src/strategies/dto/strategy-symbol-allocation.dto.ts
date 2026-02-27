import { IsArray, IsUUID, ArrayNotEmpty, IsNumber, IsOptional } from 'class-validator';

export class StrategySymbolAllocationDto {
    @IsArray()
    @ArrayNotEmpty()
    @IsUUID('all', { each: true })
    symbolIds: string[];

    @IsOptional()
    @IsNumber()
    capital_allocated?: number;
}
