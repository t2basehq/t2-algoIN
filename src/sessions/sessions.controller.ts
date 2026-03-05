import { Controller, Get, Post, Patch, Param, Body, UseGuards, Request } from '@nestjs/common';
import { SessionsService } from './sessions.service.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';
import { SkipCache } from '../common/decorators/cache.decorator.js';
import { DhanHistoricalService } from '../services/dhan-historical.service.js';
import { IntradayHistoricalRequestDto } from '../common/dto/intraday-historical-request.dto.js';

@Controller('api/v1/sessions')
@UseGuards(SupabaseAuthGuard)
export class SessionsController {
    constructor(
        private readonly sessionsService: SessionsService,
        private readonly dhanHistoricalService: DhanHistoricalService,
    ) { }

    @Get()
    @SkipCache()
    async getSessions(@CurrentUserId() userId: string) {
        return this.sessionsService.getSessions(userId);
    }

    @Post('start')
    async startSession(
        @CurrentUserId() userId: string,
        @Body('strategy_id') strategyId: string,
        @Body('symbol_id') symbolId: string,
    ) {
        // Because decorators look for snake_case but DTO expects camelCase,
        // we map them manually to ensure they are not undefined
        return this.sessionsService.startSession({ userId, strategyId, symbolId });
    }

    @Patch('stop/:id')
    async stopSession(@Param('id') sessionId: string) {
        return this.sessionsService.stopSession(sessionId);
    }

    @Post('historical/:id')
    async fetchHistorical(
        @CurrentUserId() userId: string,
        @Param('id') sessionId: string,
        @Body() body: IntradayHistoricalRequestDto,
    ) {
        return this.dhanHistoricalService.fetchAndStoreIntradayData(
            userId,
            sessionId,
            body.interval,
        );
    }
}
