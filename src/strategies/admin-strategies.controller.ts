import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards, HttpException, HttpStatus } from '@nestjs/common';
import { StrategiesService } from './strategies.service.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { StrategySymbolAllocationDto } from './dto/strategy-symbol-allocation.dto.js';
import { SkipCache } from '../common/decorators/cache.decorator.js';

@Controller('api/v1/admin/strategies')
@UseGuards(SupabaseAuthGuard)
export class AdminStrategiesController {
  constructor(private readonly strategiesService: StrategiesService) {}

  @Get(':strategyId/symbols')
  @SkipCache()
  async getStrategySymbols(@Param('strategyId') strategyId: string) {
    try {
      return await this.strategiesService.getSymbolsForStrategy(strategyId);
    } catch (e: any) {
      if (e.message === 'Strategy not found') {
        throw new HttpException(e.message, HttpStatus.NOT_FOUND);
      }
      throw e;
    }
  }

  @Post(':strategyId/symbols')
  @SkipCache()
  async addStrategySymbols(
    @Param('strategyId') strategyId: string,
    @Body() body: StrategySymbolAllocationDto,
  ) {
    try {
      return await this.strategiesService.addSymbolsToStrategy(strategyId, body.symbolIds, body.capital_allocated);
    } catch (e: any) {
      if (e.message === 'Strategy not found') {
        throw new HttpException(e.message, HttpStatus.NOT_FOUND);
      }
      if (e.message === 'One or more symbol IDs are invalid') {
        throw new HttpException(e.message, HttpStatus.BAD_REQUEST);
      }
      throw e;
    }
  }

  @Put(':strategyId/symbols')
  @SkipCache()
  async replaceStrategySymbols(
    @Param('strategyId') strategyId: string,
    @Body() body: StrategySymbolAllocationDto,
  ) {
    try {
      return await this.strategiesService.replaceSymbolsForStrategy(strategyId, body.symbolIds, body.capital_allocated);
    } catch (e: any) {
      if (e.message === 'Strategy not found') {
        throw new HttpException(e.message, HttpStatus.NOT_FOUND);
      }
      if (e.message === 'One or more symbol IDs are invalid') {
        throw new HttpException(e.message, HttpStatus.BAD_REQUEST);
      }
      throw e;
    }
  }

  @Delete(':strategyId/symbols/:symbolId')
  @SkipCache()
  async removeStrategySymbol(
    @Param('strategyId') strategyId: string,
    @Param('symbolId') symbolId: string,
  ) {
    return await this.strategiesService.removeSymbolFromStrategy(strategyId, symbolId);
  }
}
