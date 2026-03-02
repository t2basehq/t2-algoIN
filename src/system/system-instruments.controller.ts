import { Controller, Get, Post, Query, UseGuards, HttpStatus, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js'; // Requires user token
import { SkipCache } from '../common/decorators/cache.decorator.js';
import { SystemInstrumentsService } from './system-instruments.service.js';

@ApiTags('System Instruments')
@Controller('api/v1/system/instruments')
@UseGuards(SupabaseAuthGuard)
export class SystemInstrumentsController {
    constructor(private readonly systemInstrumentsService: SystemInstrumentsService) {}

    @Get('status')
    @SkipCache()
    @Header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    @Header('Pragma', 'no-cache')
    @Header('Expires', '0')
    @ApiOperation({ summary: 'Get current instrument sync status' })
    @ApiResponse({ status: 200, description: 'Runtime processing state mapped out' })
    async getStatus() {
        return this.systemInstrumentsService.getStatus();
    }

    @Get('summary')
    @SkipCache()
    @Header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    @Header('Pragma', 'no-cache')
    @Header('Expires', '0')
    @ApiOperation({ summary: 'Get total aggregate counters for active options' })
    @ApiResponse({ status: 200, description: 'Aggregate metadata of the Option Contracts DB' })
    async getSummary() {
        return this.systemInstrumentsService.getSummary();
    }

    @Get('expiries')
    @SkipCache()
    @Header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    @Header('Pragma', 'no-cache')
    @Header('Expires', '0')
    @ApiOperation({ summary: 'Get expiry breakdown' })
    @ApiQuery({ name: 'symbolId', required: false, type: String })
    @ApiResponse({ status: 200, description: 'Total numbers grouped by expiry' })
    async getExpiries(@Query('symbolId') symbolId?: string) {
        return this.systemInstrumentsService.getExpiries(symbolId);
    }

    @Get('history')
    @SkipCache()
    @Header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    @Header('Pragma', 'no-cache')
    @Header('Expires', '0')
    @ApiOperation({ summary: 'Get historical cron execution states' })
    @ApiQuery({ name: 'limit', required: false, type: Number })
    @ApiResponse({ status: 200, description: 'Sync Logs array' })
    async getHistory(@Query('limit') limit?: number) {
        return this.systemInstrumentsService.getHistory(limit ? Number(limit) : 20);
    }

    @Post('sync-all')
    @ApiOperation({ summary: 'Trigger a global manual sync' })
    @ApiResponse({ status: 200, description: 'Sync started background initialization' })
    async syncAll() {
        return this.systemInstrumentsService.triggerSync();
    }
}
