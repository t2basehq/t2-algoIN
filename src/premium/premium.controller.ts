import { Controller, Post, Param, HttpException, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam } from '@nestjs/swagger';
import { PremiumFetchService } from './premium-fetch.service.js';

@ApiTags('Premium')
@Controller('api/v1/premium')
export class PremiumController {
  constructor(private readonly premiumService: PremiumFetchService) {}

  @Post('fetch/:zoneGroupId')
  @ApiOperation({ summary: 'Fetch and save option premium 5m candles for a zone group' })
  @ApiParam({ name: 'zoneGroupId', type: 'string', description: 'UUID of the zone group' })
  async fetchPremium(@Param('zoneGroupId') zoneGroupId: string) {
    try {
      if (!zoneGroupId) {
          throw new HttpException('Zone Group ID is required', HttpStatus.BAD_REQUEST);
      }
      return await this.premiumService.fetchPremiumForZoneGroup(zoneGroupId);
    } catch (error) {
       console.error(`Error in fetchPremium controller for zone group ${zoneGroupId}:`, error);
       if (error instanceof HttpException) {
         throw error;
       }
       throw new HttpException(
         error instanceof Error ? error.message : 'Internal server error',
         HttpStatus.INTERNAL_SERVER_ERROR
       );
    }
  }
}
