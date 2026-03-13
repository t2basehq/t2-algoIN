import { Injectable, Logger } from '@nestjs/common';
import { notificationQueue } from './notification.queue.js';

export type NotificationChannel = 'TELEGRAM' | 'UI' | 'WEBSOCKET';

export interface NotificationPayload {
    userId?: string;
    type: string;
    channels: NotificationChannel[];
    data: any;
}

export interface EnqueueNotificationOptions {
    event_type: string;
    level: 'INFO' | 'SUCCESS' | 'ERROR' | 'WARN';
    message?: string;
    metadata?: Record<string, any>;
    userId?: string;
}

@Injectable()
export class NotificationService {
    private readonly logger = new Logger(NotificationService.name);

    // Low-level method — send any fully-formed payload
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

    /**
     * High-level production notification method.
     * Maps event_type → template, sends to Telegram + UI.
     * Use this for all trading engine events (SESSION_STARTED, ZONE_READY, etc.)
     */
    async enqueueNotification(options: EnqueueNotificationOptions) {
        const { event_type, level, message, metadata = {}, userId } = options;

        await this.notify({
            userId,
            type: event_type,
            channels: ['TELEGRAM', 'UI', 'WEBSOCKET'],
            data: {
                ...metadata,
                level,
                message,
            },
        });

        this.logger.debug(`[NotificationWorker] Enqueued ${event_type} (level=${level})`);
    }
}
