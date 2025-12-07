/**
 * Telegram Notification Service
 * Handles sending notifications to Telegram via bot API
 */

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { config } from '../config/config.js';
import { SupabaseService } from './supabase.service.js';

interface TelegramMessage {
    chatId: string;
    message: string;
    parseMode?: 'HTML' | 'Markdown' | 'MarkdownV2';
}

@Injectable()
export class TelegramNotificationService implements OnModuleInit {
    private readonly logger = new Logger(TelegramNotificationService.name);
    private readonly TELEGRAM_API_URL = 'https://api.telegram.org/bot';
    private systemConnectedNotificationSent = false; // Track if connected notification already sent
    private systemDisconnectedNotificationSent = false; // Track if disconnected notification already sent
    private webSocketConnectedNotificationSent = false; // Track if WebSocket connected notification already sent
    private lastWebSocketNotificationTime: number = 0; // Timestamp of last WebSocket notification
    private readonly WEBSOCKET_NOTIFICATION_COOLDOWN = 60000; // 60 seconds cooldown between notifications

    async onModuleInit() {
        this.logger.log('TelegramNotificationService initialized');
    }

    /**
     * Get Telegram bot token from environment or hardcoded for testing
     */
    private getBotToken(): string | null {
        // Hardcoded for testing
        const HARDCODED_BOT_TOKEN = '8241216328:AAGxpa-R6KLqXypvk1DDK1jj7RjS3dnGvr0';
        
        // Use hardcoded token for testing, fallback to env var
        const token = HARDCODED_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
        if (!token) {
            this.logger.warn('TELEGRAM_BOT_TOKEN not found in environment variables');
            return null;
        }
        return token;
    }

    /**
     * Get user's Telegram chat ID from profile
     */
    private async getUserChatId(userId: string): Promise<string | null> {
        try {
            const profile = await this.supabaseService.getProfile(userId);
            if (!profile) {
                return null;
            }
            return profile.telegram_chat_id || null;
        } catch (error: any) {
            this.logger.error(
                `Failed to get Telegram chat ID for user ${userId}: ${error.message}`,
            );
            return null;
        }
    }

    /**
     * Send message to Telegram
     */
    private async sendTelegramMessage(
        chatId: string,
        message: string,
        parseMode: 'HTML' | 'Markdown' | 'MarkdownV2' = 'HTML',
    ): Promise<boolean> {
        const botToken = this.getBotToken();
        if (!botToken) {
            this.logger.warn('Cannot send Telegram message: Bot token not configured');
            return false;
        }

        try {
            const url = `${this.TELEGRAM_API_URL}${botToken}/sendMessage`;
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    chat_id: chatId,
                    text: message,
                    parse_mode: parseMode,
                }),
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                this.logger.error(
                    `Failed to send Telegram message: ${response.status} - ${JSON.stringify(errorData)}`,
                );
                return false;
            }

            this.logger.debug(`Telegram message sent successfully to chat ${chatId}`);
            return true;
        } catch (error: any) {
            this.logger.error(
                `Error sending Telegram message: ${error.message}`,
                error.stack,
            );
            return false;
        }
    }

    /**
     * Send notification to a specific user
     */
    async sendNotification(
        userId: string,
        message: string,
        parseMode: 'HTML' | 'Markdown' | 'MarkdownV2' = 'HTML',
    ): Promise<boolean> {
        try {
            const chatId = await this.getUserChatId(userId);
            if (!chatId) {
                this.logger.warn(
                    `Cannot send Telegram notification: Chat ID not found for user ${userId}`,
                );
                return false;
            }

            return await this.sendTelegramMessage(chatId, message, parseMode);
        } catch (error: any) {
            this.logger.error(
                `Error sending Telegram notification to user ${userId}: ${error.message}`,
            );
            return false;
        }
    }

    /**
     * Send notification to multiple users
     */
    async sendNotificationToMultiple(
        userIds: string[],
        message: string,
        parseMode: 'HTML' | 'Markdown' | 'MarkdownV2' = 'HTML',
    ): Promise<{ success: number; failed: number }> {
        const results = await Promise.allSettled(
            userIds.map((userId) => this.sendNotification(userId, message, parseMode)),
        );

        const success = results.filter((r) => r.status === 'fulfilled' && r.value).length;
        const failed = results.length - success;

        return { success, failed };
    }

    /**
     * Get all user IDs that have telegram_chat_id set
     */
    private async getAllUsersWithTelegramChatId(): Promise<string[]> {
        try {
            if (!this.supabaseService.isDatabaseConnected()) {
                this.logger.warn('Database not connected, cannot fetch users with telegram_chat_id');
                return [];
            }

            const client = this.supabaseService.getClient();
            if (!client) {
                this.logger.warn('Supabase client not available, cannot fetch users with telegram_chat_id');
                return [];
            }

            const { data: profiles, error } = await client
                .from('profiles')
                .select('id, telegram_chat_id')
                .not('telegram_chat_id', 'is', null);

            if (error) {
                this.logger.error(
                    `Failed to fetch users with telegram_chat_id: ${error.message}`,
                );
                return [];
            }

            if (!profiles || profiles.length === 0) {
                this.logger.debug('No users with telegram_chat_id found');
                return [];
            }

            return profiles.map((p) => p.id).filter((id) => id);
        } catch (error: any) {
            this.logger.error(
                `Error fetching users with telegram_chat_id: ${error.message}`,
            );
            return [];
        }
    }

    /**
     * Send notification to all users with telegram_chat_id
     */
    async sendNotificationToAllUsers(
        message: string,
        parseMode: 'HTML' | 'Markdown' | 'MarkdownV2' = 'HTML',
    ): Promise<{ success: number; failed: number }> {
        const userIds = await this.getAllUsersWithTelegramChatId();
        if (userIds.length === 0) {
            this.logger.debug('No users with telegram_chat_id found, skipping notification');
            return { success: 0, failed: 0 };
        }

        return await this.sendNotificationToMultiple(userIds, message, parseMode);
    }

    /**
     * Send system connected notification (only once per connection)
     */
    async sendSystemConnectedNotification(userId: string): Promise<boolean> {
        // Check if notification already sent
        if (this.systemConnectedNotificationSent) {
            this.logger.debug(
                '[Telegram] SYSTEM CONNECTED notification already sent, skipping',
            );
            return true;
        }

        // Get user's chat ID from profile
        const chatId = await this.getUserChatId(userId);
        if (!chatId) {
            this.logger.warn(
                `[Telegram] Cannot send SYSTEM CONNECTED notification: Chat ID not found for user ${userId}`,
            );
            return false;
        }

        const message = 'SYSTEM CONNECTED';
        const botToken = this.getBotToken();
        
        this.logger.log(
            `[Telegram] Sending SYSTEM CONNECTED notification to chat ID: ${chatId} using bot token: ${botToken ? botToken.substring(0, 10) + '...' : 'NOT FOUND'}`,
        );
        
        const result = await this.sendTelegramMessage(chatId, message);
        
        if (result) {
            this.logger.log(
                `[Telegram] Successfully sent SYSTEM CONNECTED notification to chat ID: ${chatId}`,
            );
            // Mark as sent so it won't send again until disconnected
            this.systemConnectedNotificationSent = true;
            // Reset disconnected flag so it can send again on next disconnect
            this.systemDisconnectedNotificationSent = false;
        } else {
            this.logger.error(
                `[Telegram] Failed to send SYSTEM CONNECTED notification to chat ID: ${chatId}`,
            );
        }
        
        return result;
    }

    /**
     * Send WebSocket connected notification (only once per connection with cooldown)
     */
    async sendWebSocketConnectedNotification(userId: string): Promise<boolean> {
        const now = Date.now();
        const timeSinceLastNotification = now - this.lastWebSocketNotificationTime;
        
        // Check if notification already sent in this connection session
        if (this.webSocketConnectedNotificationSent) {
            this.logger.debug(
                '[Telegram] WEBSOCKET CONNECTED notification already sent in this session, skipping',
            );
            return true;
        }
        
        // Check cooldown period to prevent spam during rapid reconnections
        if (timeSinceLastNotification < this.WEBSOCKET_NOTIFICATION_COOLDOWN) {
            const remainingCooldown = Math.ceil((this.WEBSOCKET_NOTIFICATION_COOLDOWN - timeSinceLastNotification) / 1000);
            this.logger.debug(
                `[Telegram] WEBSOCKET CONNECTED notification in cooldown period (${remainingCooldown}s remaining), skipping`,
            );
            return true;
        }

        // Get user's chat ID from profile
        const chatId = await this.getUserChatId(userId);
        if (!chatId) {
            this.logger.warn(
                `[Telegram] Cannot send WEBSOCKET CONNECTED notification: Chat ID not found for user ${userId}`,
            );
            return false;
        }

        const message = 'WEBSOCKET CONNECTED';
        const botToken = this.getBotToken();
        
        this.logger.log(
            `[Telegram] Sending WEBSOCKET CONNECTED notification to chat ID: ${chatId} using bot token: ${botToken ? botToken.substring(0, 10) + '...' : 'NOT FOUND'}`,
        );
        
        const result = await this.sendTelegramMessage(chatId, message);
        
        if (result) {
            this.logger.log(
                `[Telegram] Successfully sent WEBSOCKET CONNECTED notification to chat ID: ${chatId}`,
            );
            // Mark as sent so it won't send again until disconnected
            this.webSocketConnectedNotificationSent = true;
            // Update timestamp for cooldown
            this.lastWebSocketNotificationTime = now;
        } else {
            this.logger.error(
                `[Telegram] Failed to send WEBSOCKET CONNECTED notification to chat ID: ${chatId}`,
            );
        }
        
        return result;
    }

    /**
     * Reset WebSocket connected notification flag (call when WebSocket manually disconnects)
     * Note: This should only be called on manual disconnect, not on automatic reconnection attempts
     */
    resetWebSocketConnectedNotification(): void {
        this.webSocketConnectedNotificationSent = false;
        // Don't reset the timestamp - keep cooldown active to prevent spam
        this.logger.debug('[Telegram] WebSocket connected notification flag reset (manual disconnect)');
    }

    /**
     * Send token expired notification
     */
    async sendTokenExpiredNotification(userId: string): Promise<boolean> {
        // Get user's chat ID from profile
        const chatId = await this.getUserChatId(userId);
        if (!chatId) {
            this.logger.warn(
                `[Telegram] Cannot send TOKEN EXPIRED notification: Chat ID not found for user ${userId}`,
            );
            return false;
        }

        const message = 'TOKEN EXPIRED';
        const botToken = this.getBotToken();
        
        this.logger.log(
            `[Telegram] Sending TOKEN EXPIRED notification to chat ID: ${chatId} using bot token: ${botToken ? botToken.substring(0, 10) + '...' : 'NOT FOUND'}`,
        );
        
        const result = await this.sendTelegramMessage(chatId, message);
        
        if (result) {
            this.logger.log(
                `[Telegram] Successfully sent TOKEN EXPIRED notification to chat ID: ${chatId}`,
            );
        } else {
            this.logger.error(
                `[Telegram] Failed to send TOKEN EXPIRED notification to chat ID: ${chatId}`,
            );
        }
        
        return result;
    }

    /**
     * Send token updated notification
     */
    async sendTokenUpdatedNotification(userId: string): Promise<boolean> {
        // Get user's chat ID from profile
        const chatId = await this.getUserChatId(userId);
        if (!chatId) {
            this.logger.warn(
                `[Telegram] Cannot send TOKEN UPDATED notification: Chat ID not found for user ${userId}`,
            );
            return false;
        }

        const message = 'TOKEN UPDATED';
        const botToken = this.getBotToken();
        
        this.logger.log(
            `[Telegram] Sending TOKEN UPDATED notification to chat ID: ${chatId} using bot token: ${botToken ? botToken.substring(0, 10) + '...' : 'NOT FOUND'}`,
        );
        
        const result = await this.sendTelegramMessage(chatId, message);
        
        if (result) {
            this.logger.log(
                `[Telegram] Successfully sent TOKEN UPDATED notification to chat ID: ${chatId}`,
            );
        } else {
            this.logger.error(
                `[Telegram] Failed to send TOKEN UPDATED notification to chat ID: ${chatId}`,
            );
        }
        
        return result;
    }

    /**
     * Send system disconnected notification (only once per disconnection)
     */
    async sendSystemDisconnectedNotification(userId: string): Promise<boolean> {
        // Check if notification already sent
        if (this.systemDisconnectedNotificationSent) {
            this.logger.debug(
                '[Telegram] SYSTEM DISCONNECTED notification already sent, skipping',
            );
            return true;
        }

        // Get user's chat ID from profile
        const chatId = await this.getUserChatId(userId);
        if (!chatId) {
            this.logger.warn(
                `[Telegram] Cannot send SYSTEM DISCONNECTED notification: Chat ID not found for user ${userId}`,
            );
            return false;
        }

        const message = 'SYSTEM DISCONNECTED';
        const botToken = this.getBotToken();
        
        this.logger.log(
            `[Telegram] Sending SYSTEM DISCONNECTED notification to chat ID: ${chatId} using bot token: ${botToken ? botToken.substring(0, 10) + '...' : 'NOT FOUND'}`,
        );
        
        const result = await this.sendTelegramMessage(chatId, message);
        
        if (result) {
            this.logger.log(
                `[Telegram] Successfully sent SYSTEM DISCONNECTED notification to chat ID: ${chatId}`,
            );
            // Mark as sent so it won't send again until connected
            this.systemDisconnectedNotificationSent = true;
            // Reset connected flag so it can send again on next connect
            this.systemConnectedNotificationSent = false;
        } else {
            this.logger.error(
                `[Telegram] Failed to send SYSTEM DISCONNECTED notification to chat ID: ${chatId}`,
            );
        }
        
        return result;
    }

    /**
     * Send order event notification
     */
    async sendOrderEventNotification(
        userId: string,
        eventType: 'new' | 'status_change' | 'filled' | 'cancelled' | 'updated',
        orderData: {
            orderId: string;
            tradingSymbol?: string;
            orderStatus?: string;
            quantity?: number;
            filledQuantity?: number;
            averagePrice?: number;
        },
    ): Promise<boolean> {
        let message = '';

        switch (eventType) {
            case 'new':
                message = `🆕 <b>New Order</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                if (orderData.quantity) {
                    message += `Quantity: ${orderData.quantity}\n`;
                }
                break;

            case 'status_change':
                message = `🔄 <b>Order Status Changed</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                if (orderData.orderStatus) {
                    message += `Status: ${orderData.orderStatus}\n`;
                }
                break;

            case 'filled':
                message = `✅ <b>Order Filled</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                if (orderData.filledQuantity) {
                    message += `Filled Qty: ${orderData.filledQuantity}\n`;
                }
                if (orderData.averagePrice) {
                    message += `Avg Price: ₹${orderData.averagePrice}\n`;
                }
                break;

            case 'cancelled':
                message = `❌ <b>Order Cancelled</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                break;

            case 'updated':
                message = `📝 <b>Order Updated</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                if (orderData.orderStatus) {
                    message += `Status: ${orderData.orderStatus}\n`;
                }
                break;
        }

        message += `\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

        return await this.sendNotification(userId, message, 'HTML');
    }

    /**
     * Send swing TP hit notification
     */
    async sendSwingTPHitNotification(
        userId: string,
        tpType: 'TP1' | 'TP2',
        orderData: {
            orderId: string;
            tradingSymbol?: string;
            swingValue: number;
            spotPrice: number;
            orderSecurityPrice?: number | null;
        },
    ): Promise<boolean> {
        const emoji = tpType === 'TP1' ? '🎯' : '🎯🎯';
        let message = `${emoji} <b>${tpType} Hit!</b>\n\n`;
        message += `Order ID: ${orderData.orderId}\n`;
        if (orderData.tradingSymbol) {
            message += `Symbol: ${orderData.tradingSymbol}\n`;
        }
        message += `Swing Value: ₹${orderData.swingValue}\n`;
        message += `Spot Price: ₹${orderData.spotPrice}\n`;
        if (orderData.orderSecurityPrice !== null && orderData.orderSecurityPrice !== undefined) {
            message += `Order Security Price: ₹${orderData.orderSecurityPrice}\n`;
        }
        message += `\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

        return await this.sendNotification(userId, message, 'HTML');
    }

    /**
     * Send custom notification
     */
    async sendCustomNotification(
        userId: string,
        title: string,
        content: string,
        parseMode: 'HTML' | 'Markdown' | 'MarkdownV2' = 'HTML',
    ): Promise<boolean> {
        const message = `<b>${title}</b>\n\n${content}\n\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;
        return await this.sendNotification(userId, message, parseMode);
    }

    constructor(private readonly supabaseService: SupabaseService) {}
}

