import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { StrategiesService } from './strategies.service.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';
import { SkipCache } from '../common/decorators/cache.decorator.js';

@Controller('api/v1/strategies')
@UseGuards(SupabaseAuthGuard)
export class StrategiesController {
  constructor(private readonly strategiesService: StrategiesService) {}

  @Get('allocated')
  @SkipCache()
  async getAllocatedStrategies(@CurrentUserId() userId: string) {
    return this.strategiesService.getAllocatedStrategies(userId);
  }

  @Get('instances')
  @SkipCache()
  async getUserStrategyInstances(@CurrentUserId() userId: string) {
    return this.strategiesService.getUserStrategyInstances(userId);
  }

  @Get()
  @SkipCache()
  async getStrategies(@CurrentUserId() userId: string) {
    return this.strategiesService.getStrategies(userId);
  }

  @Post(':strategyId/activate')
  @SkipCache()
  async activateStrategy(
    @Param('strategyId') strategyId: string,
    @Body('symbol_id') symbolId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.strategiesService.activateStrategy(userId, strategyId, symbolId);
  }

  @Post('instance/:instanceId/pause')
  @SkipCache()
  async pauseStrategy(@Param('instanceId') instanceId: string) {
    return this.strategiesService.pauseStrategy(instanceId);
  }
}
