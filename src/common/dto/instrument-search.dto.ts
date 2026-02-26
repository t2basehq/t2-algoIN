/**
 * Instrument Search DTOs
 */

import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional, IsNotEmpty } from 'class-validator';

/**
 * Request DTO for searching instruments
 */
export class SearchInstrumentsRequestDto {
    @ApiProperty({
        description: 'Instrument key to search for - searches across tradingSymbol, symbol, name, and other fields (case-insensitive partial match)',
        example: 'CRUDEOIL',
        required: false,
    })
    @IsOptional()
    @IsString()
    instrument?: string;

    @ApiProperty({
        description: 'Symbol or name to search for (case-insensitive partial match) - DEPRECATED: use instrument instead',
        example: 'CRUDEOIL',
        required: false,
    })
    @IsOptional()
    @IsString()
    symbol?: string;

    @ApiProperty({
        description: 'Instrument name to search for (case-insensitive partial match)',
        example: 'Crude Oil',
        required: false,
    })
    @IsOptional()
    @IsString()
    name?: string;

    @ApiProperty({
        description: 'Security ID to search for (exact match)',
        example: '100000',
        required: false,
    })
    @IsOptional()
    @IsString()
    securityId?: string;

    @ApiProperty({
        description: 'Trading symbol to search for (case-insensitive partial match)',
        example: 'CRUDEOIL',
        required: false,
    })
    @IsOptional()
    @IsString()
    tradingSymbol?: string;

    @ApiProperty({
        description: 'Symbol name to search for (exact match on symbolname field only, case-insensitive)',
        example: 'NIFTY',
        required: false,
    })
    @IsOptional()
    @IsString()
    symbolname?: string;

    @ApiProperty({
        description: 'Display name to search for (case-insensitive partial match)',
        example: 'Crude Oil',
        required: false,
    })
    @IsOptional()
    @IsString()
    displayname?: string;

    @ApiProperty({
        description: 'Underlying symbol to search for (exact match, case-insensitive)',
        example: 'FINNIFTY',
        required: false,
    })
    @IsOptional()
    @IsString()
    underlyingsymbol?: string;
}

/**
 * Instrument data from DhanHQ
 */
export class InstrumentDataDto {
    @ApiProperty({ description: 'Security ID', example: '100000' })
    securityId: string;

    @ApiProperty({ description: 'Symbol', example: 'CRUDEOIL' })
    symbol: string;

    @ApiProperty({ description: 'Trading symbol', example: 'CRUDEOIL' })
    tradingSymbol: string;

    @ApiProperty({ description: 'Instrument name', example: 'Crude Oil' })
    name: string;

    @ApiProperty({ description: 'Exchange segment', example: 'MCX_COM' })
    exchangeSegment: string;

    // Additional fields from DhanHQ API (not decorated as index signatures can't have decorators)
    [key: string]: any;
}

/**
 * Response DTO for instrument search
 */
export class SearchInstrumentsResponseDto {
    @ApiProperty({ description: 'Success status', example: true })
    success: boolean;

    @ApiProperty({
        description: 'Filtered instruments',
        type: [InstrumentDataDto],
    })
    data: InstrumentDataDto[];

    @ApiProperty({ description: 'Total count of filtered instruments', example: 5 })
    count: number;

    @ApiProperty({ description: 'Exchange segment searched', example: 'MCX_COM' })
    exchangeSegment: string;

    @ApiProperty({ description: 'Search filters applied' })
    filters: {
        instrument?: string;
        symbol?: string;
        name?: string;
        securityId?: string;
        tradingSymbol?: string;
        symbolname?: string;
        displayname?: string;
        underlyingsymbol?: string;
    };

    @ApiProperty({ description: 'Response timestamp', example: '2025-12-02T08:00:00.000Z' })
    timestamp: string;
}

