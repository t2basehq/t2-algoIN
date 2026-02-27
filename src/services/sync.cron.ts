import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DhanSyncService } from './dhan-sync.service.js';

@Injectable()
export class SyncCron {
    private readonly logger = new Logger(SyncCron.name);

    constructor(private readonly dhanSyncService: DhanSyncService) { }

    /**
     * Polls Dhan API every 5 minutes at the 30-second mark
     * Examples: 00:00:30, 00:05:30, 00:10:30, etc.
     */
    @Cron('30 */5 * * * *')
    async handleFiveMinuteCandleSync() {
        this.logger.debug('Triggering Dhan historical data sync...');
        await this.dhanSyncService.fetchRecentCandles();
    }
}
