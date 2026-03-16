
import { Controller, Get, Post, Patch, Param, Body, UseGuards, InternalServerErrorException } from '@nestjs/common';
import { SessionsService } from './sessions.service.js';
import { SessionStatusDto } from './dto/session-status.dto.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';
import { SkipCache } from '../common/decorators/cache.decorator.js';
import { DhanHistoricalService } from '../services/dhan-historical.service.js';
import { IntradayHistoricalRequestDto } from '../common/dto/intraday-historical-request.dto.js';
import { SupabaseService } from '../services/supabase.service.js';

@Controller('api/v1/sessions')
@UseGuards(SupabaseAuthGuard)
export class SessionsController {
    constructor(
        private readonly sessionsService: SessionsService,
        private readonly dhanHistoricalService: DhanHistoricalService,
        private readonly supabase: SupabaseService,
    ) { }

    @Get()
    @SkipCache()
    async getSessions(@CurrentUserId() userId: string) {
        return this.sessionsService.getSessions(userId);
    }

    @Get('trades')
    @SkipCache()
    async getUserTrades(@CurrentUserId() userId: string) {
        return this.sessionsService.getUserTrades(userId);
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

    @Get(':id/audit')
    async getSessionAuditLogs(@Param('id') sessionId: string) {
        // We use the service role here to just quickly fetch the logs directly from the controller
        // since this is an admin dashboard view
        const client = this.supabase.getServiceRoleClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        const { data, error } = await client
            .from('audit_logs')
            .select('*')
            .eq('trading_session_id', sessionId)
            .order('created_at', { ascending: false });

        if (error) {
            throw new InternalServerErrorException(error.message);
        }

        return {
            success: true,
            data
        };
    }

    @Get(':id/trades')
    async getSessionTrades(@Param('id') sessionId: string) {
        const client = this.supabase.getServiceRoleClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        const { data, error } = await client
            .from('trades')
            .select('*')
            .eq('trading_session_id', sessionId)
            .order('created_at', { ascending: true });

        if (error) {
            throw new InternalServerErrorException(error.message);
        }

        return {
            success: true,
            data
        };
    }

    @Get(':id/status')
    @SkipCache()
    async getSessionStatus(@Param('id') sessionId: string): Promise<SessionStatusDto> {
        return this.sessionsService.getSessionStatus(sessionId);
    }

    @Get(':id/stats')
    @SkipCache()
    async getSessionStats(@Param('id') sessionId: string) {
        return this.sessionsService.getWinRateStats(sessionId);
    }
}
