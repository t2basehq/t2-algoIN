import { Controller, Post, Get, Delete, Body, Param, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody, ApiParam } from '@nestjs/swagger';
import { ZonesService } from './zones.service.js';
import { CreateBulkZonesDto } from './dto/zones.dto.js';
import { SkipCache } from '../common/decorators/cache.decorator.js';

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
    @SkipCache() // Always fetch live data - zones change when user adds/deletes them
    @ApiOperation({ summary: 'Get all active zones for a specific symbol' })
    @ApiParam({ name: 'symbolId', description: 'The trading symbol (e.g., RELIANCE)' })
    @ApiResponse({ status: 200, description: 'List of active zones for the symbol.' })
    @ApiResponse({ status: 500, description: 'Internal server error.' })
    async getZonesBySymbol(@Param('symbolId') symbolId: string) {
        return this.zonesService.getZonesBySymbol(symbolId);
    }

    @Get(':symbolId/strategies')
    @SkipCache()
    @ApiOperation({ summary: 'Get all strategy instances and their nested lifecycle events for a specific symbol' })
    @ApiParam({ name: 'symbolId', description: 'The trading symbol (e.g., RELIANCE)' })
    @ApiResponse({ status: 200, description: 'List of strategies and events for the symbol.' })
    @ApiResponse({ status: 500, description: 'Internal server error.' })
    async getStrategiesBySymbol(@Param('symbolId') symbolId: string) {
        return this.zonesService.getStrategiesBySymbol(symbolId);
    }

    @Delete(':id')
    @SkipCache() // Mutations must never be served from cache
    @ApiOperation({ summary: 'Delete a specific active zone by ID' })
    @ApiParam({ name: 'id', description: 'The UUID of the zone to delete' })
    @ApiResponse({ status: 200, description: 'Zone deleted successfully.' })
    @ApiResponse({ status: 404, description: 'Zone not found.' })
    @ApiResponse({ status: 500, description: 'Internal server error.' })
    async deleteZone(@Param('id') id: string) {
        return this.zonesService.deleteZone(id);
    }
}
