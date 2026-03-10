import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from './supabase.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { decrypt } from '../common/utils/encryption.util.js';
import { config } from '../config/config.js';

@Injectable()
export class TokenCheckCron {
    private readonly logger = new Logger(TokenCheckCron.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly notificationService: NotificationService,
    ) { }

    /**
     * Polls the Dhan API every 30 minutes to check if access tokens are still valid.
     * Starts at the 15-minute mark (e.g., 00:15, 00:45, etc.) to space out from other crons.
     */
    @Cron('0 15,45 * * * *')
    async handleTokenExpirationCheck() {
        this.logger.debug('Running TokenCheckCron: Checking for expired tokens...');

        const profiles = await this.supabaseService.getAllProfilesWithTokens();
        if (!profiles || profiles.length === 0) {
            this.logger.debug('TokenCheckCron: No profiles with tokens found.');
            return;
        }

        const dhanConfig = config.dhan;
        const apiUrl = `${dhanConfig.baseUrl}/v2/profile`;

        for (const profile of profiles) {
            try {
                // Decrypt the token
                let accessToken: string;
                try {
                    accessToken = await decrypt(profile.dhan_access_token);
                } catch (e: any) {
                    this.logger.error(`TokenCheckCron: Decryption failed for user ${profile.id}`);
                    continue;
                }

                // Check active status
                const response = await fetch(apiUrl, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        'access-token': accessToken,
                    },
                });

                if (response.status === 401) {
                    const errorText = await response.text();

                    if (
                        errorText.includes('invalid') ||
                        errorText.includes('expired') ||
                        errorText.includes('Invalid_Authentication') ||
                        errorText.includes('DH-901')
                    ) {
                        this.logger.warn(`TokenCheckCron: Found expired token for user ${profile.id}`);

                        // Only notify if we haven't sent a notification in the last 24 hours
                        const message = 'Your DhanHQ access token has expired. Please log in again to generate a new token and ensure continuous trading automation.';

                        const alreadyNotified = await this.supabaseService.hasTokenExpiredNotification(
                            profile.id,
                            message
                        );

                        if (!alreadyNotified) {
                            // Send notification via BullMQ
                            await this.notificationService.notify({
                                userId: profile.id,
                                type: 'TOKEN_EVENT',
                                channels: ['TELEGRAM', 'UI'],
                                data: {
                                    title: 'Token Expired',
                                    message: message,
                                    level: 'error',
                                    metadata: {
                                        source: 'token_cron_check',
                                        action: 'token_expired',
                                        timestamp: new Date().toISOString(),
                                    }
                                }
                            });

                            this.logger.log(`TokenCheckCron: Notifications dispatched for user ${profile.id}.`);
                        } else {
                            this.logger.debug(`TokenCheckCron: Already notified user ${profile.id} about expired token.`);
                        }
                    }
                }
            } catch (error: any) {
                this.logger.error(`TokenCheckCron: Error validating token for user ${profile.id}:`, error.message);
            }
        }

        this.logger.debug('TokenCheckCron: Checking process completed.');
    }
}
