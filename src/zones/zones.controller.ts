import { Controller, Post, Get, Body, Param, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody, ApiParam } from '@nestjs/swagger';
import { ZonesService } from './zones.service.js';
import { CreateBulkZonesDto } from './dto/zones.dto.js';

@ApiTags('Zones')
@Controller('api/v1/zones')
export class ZonesController {
    constructor(private readonly zonesService: ZonesService) {}

    @Post('bulk')
    @HttpCode(HttpStatus.CREATED)
    @ApiOperation({ summary: 'Bulk insert multiple support and resistance zones' })
    @ApiBody({ type: CreateBulkZonesDto })
    @ApiResponse({ status: 201, description: 'Zones successfully created.' })
    @ApiResponse({ status: 400, description: 'Invalid input data.' })
    @ApiResponse({ status: 500, description: 'Internal server error.' })
    async createBulk(@Body() createBulkZonesDto: CreateBulkZonesDto) {
        return this.zonesService.createBulk(createBulkZonesDto);
    }

    @Get(':symbolId')
    @ApiOperation({ summary: 'Get all active zones for a specific symbol' })
    @ApiParam({ name: 'symbolId', description: 'The trading symbol (e.g., RELIANCE)' })
    @ApiResponse({ status: 200, description: 'List of active zones for the symbol.' })
    @ApiResponse({ status: 500, description: 'Internal server error.' })
    async getZonesBySymbol(@Param('symbolId') symbolId: string) {
        return this.zonesService.getZonesBySymbol(symbolId);
    }
}
