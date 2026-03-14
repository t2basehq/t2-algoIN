import { Controller, Get, Post, Patch, Param, Body, UseGuards } from '@nestjs/common';
import { StrategiesService } from './strategies.service.js';
import { ActivateStrategyDto } from './dto/activate-strategy.dto.js';
import { UpdateStrategyInstanceDto } from './dto/update-strategy-instance.dto.js';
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

  @Get('overview')
  @SkipCache()
  async getStrategyOverview() {
    return this.strategiesService.getStrategyOverview();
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

  @Post(':strategyId/test-activate')
  async testActivate(
    @Param('strategyId') strategyId: string,
    @Body() body: ActivateStrategyDto,
  ) {
    console.log('[DEBUG] testActivate body:', body);
    return body;
  }

  @Post(':strategyId/activate')
  @SkipCache()
  async activateStrategy(
    @Param('strategyId') strategyId: string,
    @Body() body: ActivateStrategyDto,
    @CurrentUserId() userId: string,
  ) {
    return this.strategiesService.activateStrategy(userId, strategyId, body.symbol_id, body.lots_per_trade);
  }

  @Post('instance/:instanceId/pause')
  @SkipCache()
  async pauseStrategy(@Param('instanceId') instanceId: string) {
    return this.strategiesService.pauseStrategy(instanceId);
  }

  @Patch('instances/:id')
  @SkipCache()
  async updateStrategyInstance(
    @Param('id') id: string,
    @Body() body: UpdateStrategyInstanceDto,
    @CurrentUserId() userId: string,
  ) {
    return this.strategiesService.updateStrategyInstance(userId, id, body.lots_per_trade);
  }
}
