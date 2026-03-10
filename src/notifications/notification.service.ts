import { Injectable, Logger } from '@nestjs/common';
import { notificationQueue } from './notification.queue.js';

export type NotificationChannel = 'TELEGRAM' | 'UI' | 'WEBSOCKET';

export interface NotificationPayload {
    userId?: string;
    type: string;
    channels: NotificationChannel[];
    data: any;
}

@Injectable()
export class NotificationService {
    private readonly logger = new Logger(NotificationService.name);

    async notify(payload: NotificationPayload) {
        try {
            await notificationQueue.add('send-notification', payload, {
                attempts: 5,
                backoff: {
                    type: 'exponential',
                    delay: 5000,
                },
                removeOnComplete: true,
                removeOnFail: false,
            });
            this.logger.debug(`Notification added to queue: ${payload.type}`);
        } catch (error: any) {
            this.logger.error(`Failed to enqueue notification: ${error.message}`, error.stack);
        }
    }
}
