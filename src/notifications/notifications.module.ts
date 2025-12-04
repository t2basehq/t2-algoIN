/**
 * Notifications Module
 * Handles notification operations
 */

import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [DatabaseModule],
  controllers: [NotificationsController],
})
export class NotificationsModule {}

