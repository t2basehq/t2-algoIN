import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Worker, Job } from 'bullmq';
import { redisConnection } from '../redis/redis.config.js';
import { NotificationTemplates } from './notification.templates.js';
import { TelegramNotificationService } from '../services/telegram-notification.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { MarketGateway } from '../websocket/market.gateway.js';
import { NotificationPayload } from './notification.service.js';

@Injectable()
export class NotificationProcessor implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(NotificationProcessor.name);
    private worker: Worker<NotificationPayload>;

    constructor(
        private readonly telegramNotificationService: TelegramNotificationService,
        private readonly supabaseService: SupabaseService,
        private readonly marketGateway: MarketGateway,
    ) {}

    onModuleInit() {
        this.logger.log('Initializing Notification Worker...');
        
        this.worker = new Worker<NotificationPayload>(
            'notifications',
            async (job: Job<NotificationPayload>) => {
                const { type, channels, data, userId } = job.data;
                this.logger.debug(`[NotificationWorker] Processing job ${job.id} of type ${type}`);

                const templateFn = NotificationTemplates[type];
                if (!templateFn) {
                    this.logger.error(`[NotificationWorker] Template not found for type: ${type}`);
                    return;
                }

                const template = templateFn(data);

                try {
                    // 1. Telegram Notifications
                    if (channels.includes('TELEGRAM') && userId) {
                        try {
                            const timeString = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
                            const telegramMessage = `${template.telegram.trim() || template.ui || template.title}\n\nTime: ${timeString}`;
                            
                            await this.telegramNotificationService.sendNotification(
                                userId,
                                telegramMessage
                            );
                            this.logger.debug(`[NotificationWorker] Telegram sent for job ${job.id}`);
                        } catch (err: any) {
                            this.logger.error(`[NotificationWorker] Telegram failed: ${err.message}`);
                        }
                    }

                    // 2. UI Notifications (Supabase DB)
                    if (channels.includes('UI') && userId) {
                        try {
                            await this.supabaseService.createNotification(userId, {
                                title: template.title,
                                message: template.ui,
                                metadata: data,
                                type: data.level || 'info'
                            });
                            this.logger.debug(`[NotificationWorker] UI notification created for job ${job.id}`);
                        } catch (err: any) {
                            this.logger.error(`[NotificationWorker] UI notification failed: ${err.message}`);
                        }
                    }

                    // 3. WebSocket Notifications
                    if (channels.includes('WEBSOCKET')) {
                        try {
                            // Emit to specific user if userId is provided, else broadcast
                            if (userId) {
                                // Assume we can emit to a specific user room, or broadcast with userId in payload
                                this.marketGateway.server.emit('sys_notification', { ...data, userId });
                            } else {
                                this.marketGateway.server.emit('sys_notification', data);
                            }
                            this.logger.debug(`[NotificationWorker] WebSocket emitted for job ${job.id}`);
                        } catch (err: any) {
                            this.logger.error(`[NotificationWorker] WebSocket failed: ${err.message}`);
                        }
                    }

                } catch (error: any) {
                    this.logger.error(`[NotificationWorker] Error processing job ${job.id}: ${error.message}`);
                    throw error; // Let BullMQ retry
                }
            },
            { connection: redisConnection as any }
        );

        this.worker.on('completed', (job: Job) => {
            this.logger.debug(`[NotificationWorker] Job ${job.id} has completed!`);
        });

        this.worker.on('failed', (job: Job | undefined, err: Error) => {
            this.logger.error(`[NotificationWorker] Job ${job?.id} has failed with ${err.message}`);
        });
    }

    async onModuleDestroy() {
        if (this.worker) {
            this.logger.log('Closing Notification Worker...');
            await this.worker.close();
        }
    }
}
