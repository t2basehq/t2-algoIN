import { Controller, Post, Param, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { StrikeSelectionService } from './strike-selection.service.js';

@ApiTags('Strike Selection')
@Controller('api/v1/strike-selection')
export class StrikeSelectionController {
    constructor(private readonly strikeSelectionService: StrikeSelectionService) {}

    @Post('prepare/:tradingSessionId/:zoneGroupId')
    @HttpCode(HttpStatus.OK) // Using 200 OK since it might be an upsert and not always a brand new creation
    @ApiOperation({ summary: 'Dual side precomputation for option strikes based on a session and zone group' })
    @ApiParam({ name: 'tradingSessionId', description: 'The UUID of the trading session' })
    @ApiParam({ name: 'zoneGroupId', description: 'The UUID of the zone group to precompute strikes for' })
    @ApiResponse({ status: 200, description: 'Strike selections prepared successfully.' })
    @ApiResponse({ status: 404, description: 'Zones or bounded active contracts not found.' })
    @ApiResponse({ status: 500, description: 'Internal server error.' })
    async prepareStrikes(
        @Param('tradingSessionId') tradingSessionId: string, 
        @Param('zoneGroupId') zoneGroupId: string
    ) {
        return this.strikeSelectionService.prepareStrikesForZones(tradingSessionId, zoneGroupId);
    }
}
