/**
 * Notifications Module
 * Handles notification operations
 */

import { Module, Global } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { DatabaseModule } from '../database/database.module.js';
import { NotificationService } from './notification.service.js';
import { NotificationProcessor } from './notification.processor.js';
import { MarketWebSocketModule } from '../websocket/market.module.js';

@Global()
@Module({
  imports: [DatabaseModule, MarketWebSocketModule],
  controllers: [NotificationsController],
  providers: [NotificationService, NotificationProcessor],
  exports: [NotificationService],
})
export class NotificationsModule {}

