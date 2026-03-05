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
    async startSession(@Body() body: { strategyId: string, symbolId: string }, @Request() req: any) {
        const userId = req.user?.id || '29eb51e0-6e1e-4361-bd80-2a54b38dcd37';
        const { strategyId, symbolId } = body;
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
