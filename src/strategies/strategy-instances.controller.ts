import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { StrategiesService } from './strategies.service.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';
import { SkipCache } from '../common/decorators/cache.decorator.js';

@Controller('api/v1/strategy-instances')
@UseGuards(SupabaseAuthGuard)
export class StrategyInstancesController {
  constructor(private readonly strategiesService: StrategiesService) {}

  /**
   * GET /api/v1/strategy-instances/:id/sessions
   * Returns all trading sessions for the given strategy instance.
   * Only accessible by the instance owner.
   */
  @Get(':id/sessions')
  @SkipCache()
  async getSessionsByInstance(
    @Param('id') instanceId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.strategiesService.getSessionsByStrategyInstance(instanceId, userId);
  }

  /**
   * GET /api/v1/strategy-instances/:id/trades
   * Returns all trades for the given strategy instance.
   * Only accessible by the instance owner.
   */
  @Get(':id/trades')
  @SkipCache()
  async getTradesByInstance(
    @Param('id') instanceId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.strategiesService.getTradesByStrategyInstance(instanceId, userId);
  }
}
